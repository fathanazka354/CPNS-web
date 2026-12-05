#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/cpns-studio"
APP_NAME="cpns-studio"
APP_PORT="3001"
DOMAIN="${1:-}"

if [ -z "$DOMAIN" ]; then
  read -rp "Masukkan domain/subdomain CPNS (contoh: cpns-fathan.duckdns.org): " DOMAIN
fi

if [ -z "$DOMAIN" ]; then
  echo "Error: domain wajib diisi."
  exit 1
fi

echo "==> Memeriksa paket dasar (git, nginx, certbot)..."
sudo apt update -y
sudo apt install -y git nginx certbot python3-certbot-nginx curl openssl

if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'parseInt(process.versions.node, 10)')" -lt 18 ]; then
  echo "==> Memasang Node.js 20..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> Memasang PM2..."
  sudo npm install -g pm2
fi

cd "$APP_DIR"

if [ ! -f .env ]; then
  cp .env.example .env
fi

# Pastikan listen di port 3001 localhost belakang Nginx (agar tidak bentrok dengan IELTS di 3000)
if grep -q '^PORT=' .env; then
  sed -i "s|^PORT=.*|PORT=${APP_PORT}|" .env
else
  echo "PORT=${APP_PORT}" >> .env
fi

if grep -q '^# *HOST=' .env; then
  sed -i 's/^# *HOST=.*/HOST=127.0.0.1/' .env
elif ! grep -q '^HOST=' .env; then
  echo 'HOST=127.0.0.1' >> .env
fi

# Generate ADMIN_SECRET permanen agar sesi login admin tidak reset saat PM2 restart
if grep -q '^# *ADMIN_SECRET=' .env || ! grep -q '^ADMIN_SECRET=' .env; then
  RAND_SECRET="$(openssl rand -hex 32)"
  if grep -q '^# *ADMIN_SECRET=' .env; then
    sed -i "s|^# *ADMIN_SECRET=.*|ADMIN_SECRET=${RAND_SECRET}|" .env
  else
    echo "ADMIN_SECRET=${RAND_SECRET}" >> .env
  fi
fi

CURRENT_KEY="$(grep '^GEMINI_API_KEY=' .env | cut -d'=' -f2- || true)"
if [ -z "$CURRENT_KEY" ] || [ "$CURRENT_KEY" = "your-gemini-api-key-here" ]; then
  read -rp "Masukkan GEMINI_API_KEY (kosongkan jika mau diisi manual nanti): " INPUT_KEY
  if [ -n "$INPUT_KEY" ]; then
    sed -i "s|^GEMINI_API_KEY=.*|GEMINI_API_KEY=${INPUT_KEY}|" .env
  fi
fi

echo "==> Menjalankan $APP_NAME dengan PM2 di port $APP_PORT..."
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME" --update-env
else
  pm2 start backend/server.js --name "$APP_NAME"
fi
pm2 save

echo "==> Mengatur Nginx untuk $DOMAIN -> 127.0.0.1:$APP_PORT..."
sudo tee "/etc/nginx/sites-available/$APP_NAME" > /dev/null <<EOF
server {
    listen 80;
    server_name $DOMAIN;

    # Selaraskan dengan MAX_BODY_MB=30 untuk upload PDF/gambar soal
    client_max_body_size 35M;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }
}
EOF

sudo ln -sf "/etc/nginx/sites-available/$APP_NAME" "/etc/nginx/sites-enabled/$APP_NAME"
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx

if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp >/dev/null || true
  sudo ufw allow 443/tcp >/dev/null || true
fi

echo "==> Memasang SSL HTTPS (Certbot)..."
sudo certbot --nginx -d "$DOMAIN"

echo ""
echo "Selesai! Buka https://$DOMAIN di browser."
echo "Cek PM2: pm2 status"
