# Panduan Deploy CPNS SKD Studio di VPS yang Sama dengan IELTS

Aplikasi CPNS berjalan pada **port `3001`** (`HOST=127.0.0.1`) dan nama PM2 **`cpns-studio`**, sehingga dapat berjalan berdampingan dengan `ielts-studio` (port `3000`) di satu VPS yang sama tanpa konflik.

> Gunakan subdomain terpisah (misal `cpns-fathan.duckdns.org` dari DuckDNS atau subdomain domain Anda) karena seluruh route frontend (`/simulasi`, `/materi`, `/bank`, `/riwayat`) dan `/api/*` berjalan pada root domain.

---

## Langkah 1 — Siapkan Subdomain (DuckDNS / DNS)
1. Buka **https://www.duckdns.org/** (atau panel DNS domain Anda).
2. Buat subdomain baru, misalnya **`cpns-fathan.duckdns.org`**.
3. Arahkan ke **IP Public VPS yang sama** dengan server IELTS Anda.

---

## Langkah 2 — Push Perubahan Terbaru dari Lokal (Jika Ada)
Dari folder `/Users/fathanazka/Downloads/Mock Test AI CPNS` di komputer Anda:
```bash
git status
git add .
git commit -m "Add VPS deploy setup"
git push -u origin main
```
*(Ganti `main` ke `master` jika branch default Anda `master`.)*

---

## Langkah 3 — Masuk ke VPS & Clone Repository
Login SSH ke VPS Anda:
```bash
ssh root@IP_VPS_ANDA
```

Buat folder `/var/www/cpns-studio` dan clone repo GitHub:
```bash
sudo mkdir -p /var/www/cpns-studio
sudo chown -R $USER:$USER /var/www/cpns-studio
cd /var/www/cpns-studio
git clone https://github.com/fathanazka354/CPNS-web.git .
```

---

## Langkah 4 — Jalankan Setup Otomatis (atau Manual)

### Cara Cepat (Menggunakan `setup-vps.sh`)
```bash
cd /var/www/cpns-studio
chmod +x setup-vps.sh
./setup-vps.sh cpns-fathan.duckdns.org
```
Script akan otomatis:
- Membuat `.env` (`PORT=3001`, `HOST=127.0.0.1`, `ADMIN_SECRET` acak).
- Meminta `GEMINI_API_KEY` (Anda bisa menyalin key yang sama dari `/var/www/ielts-studio/.env`).
- Menjalankan `pm2 start backend/server.js --name cpns-studio` dan `pm2 save`.
- Membuat konfigurasi Nginx dengan `client_max_body_size 35M` dan `proxy_pass http://127.0.0.1:3001`.
- Memasang SSL HTTPS via `certbot --nginx`.

### Cara Manual (Alternatif)
1. Buat `.env`:
   ```bash
   cd /var/www/cpns-studio
   cp .env.example .env
   nano .env
   ```
   Pastikan terisi:
   ```env
   PORT=3001
   HOST=127.0.0.1
   MAX_BODY_MB=30
   AI_PROVIDER=gemini
   GEMINI_API_KEY=ISI_API_KEY_GEMINI_ANDA
   ADMIN_USERNAME=root
   ADMIN_PASSWORD=fathan
   ADMIN_SECRET=isi-string-acak-panjang
   ```
2. Jalankan via PM2:
   ```bash
   pm2 start backend/server.js --name cpns-studio
   pm2 save
   curl http://127.0.0.1:3001/api/health
   ```
3. Buat virtual host Nginx `/etc/nginx/sites-available/cpns-studio`:
   ```nginx
   server {
       listen 80;
       server_name cpns-fathan.duckdns.org;

       client_max_body_size 35M;

       location / {
           proxy_pass http://127.0.0.1:3001;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 120s;
           proxy_send_timeout 120s;
       }
   }
   ```
4. Aktifkan Nginx & pasang SSL:
   ```bash
   sudo ln -s /etc/nginx/sites-available/cpns-studio /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl reload nginx
   sudo certbot --nginx -d cpns-fathan.duckdns.org
   ```

---

## Langkah 5 — Verifikasi & Update di Masa Depan
Cek kedua aplikasi berjalan bersamaan di PM2:
```bash
pm2 status
# Harus terlihat: ielts-studio (online) dan cpns-studio (online)
```

Cara update kode jika nanti ada push baru ke GitHub:
```bash
cd /var/www/cpns-studio
git pull
pm2 restart cpns-studio --update-env
```
