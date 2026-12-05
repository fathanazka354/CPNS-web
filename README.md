# CPNS SKD Assessment Studio

Aplikasi persiapan **SKD CPNS (TWK, TIU, TKP)** berbasis web yang ringan (*zero-dependency*), dengan alur simulasi CAT, latihan soal & pembahasan terpandu, materi per kategori, pembacaan & import soal dari PDF, mode fokus, dan riwayat hasil tes.

## Fitur Utama

- **Simulasi CAT (Mock Test)**:
  - Preset **Full Mock CAT SKD (110 soal · 100 menit)**, **Mini Mock (30 soal · 27 menit)**, simulasi khusus per kategori (**TWK 30**, **TIU 35**, **TKP 45**), atau **Custom**.
  - Navigasi nomor soal CAT (Dijawab, Ragu-ragu, Kosong), timer mundur, pintasan keyboard (`A–E` / `1–5` dan panah kiri/kanan), serta **Mode Fokus** layar penuh (`F` / `Esc`).
  - Evaluasi otomatis terhadap **Ambang Batas Resmi** (**TWK 65 · TIU 80 · TKP 166**) dan analisis sub-materi terkuat/terlemah.
- **Latihan Soal & Pembahasan**:
  - Filter per kategori (**TWK**, **TIU**, **TKP**), sub-materi, paket PDF tersimpan, atau generate soal baru via AI.
  - Cek jawaban langsung per soal beserta pembahasan lengkap, bobot TKP 1–5 tiap opsi, trik cepat, jebakan umum, dan tombol **Jelaskan Detail (AI)**.
- **Materi Kategori**:
  - Ringkasan kisi-kisi resmi KemenPAN-RB, poin hafalan, trik cepat, dan contoh kasus mini untuk seluruh sub-materi TWK, TIU, dan TKP, lengkap dengan tombol langsung ke latihan soal topik terkait.
- **Import Soal dari PDF & Bank Soal**:
  - Mendukung unggah file `.pdf` atau tempel teks soal.
  - Tersedia dua metode pembacaan: **AI Smart PDF Reader** (membaca PDF digital maupun scan sekaligus melengkapi pembahasan) dan **Parser Teks Lokal** (*offline* tanpa API key).
  - Preview & editor interaktif sebelum soal disimpan ke `data/questions.json`.
- **Riwayat & Laporan Cetak**:
  - Rekap skor, tingkat kelulusan ambang batas, filter per mode/kategori, **Ulangi Soal yang Sama**, serta **Print / Simpan PDF**.

## Cara Menjalankan

1. Masuk ke folder proyek:
   ```bash
   cd "../Mock Test AI CPNS"
   ```
2. (Opsional untuk fitur AI & Smart PDF Reader) Salin `.env.example` menjadi `.env` lalu isi `GEMINI_API_KEY` (atau `ANTHROPIC_API_KEY`):
   ```bash
   cp .env.example .env
   ```
   > Tanpa API key, seluruh fitur Bank Lokal, Materi, Simulasi CAT, Latihan Soal, Parser PDF Lokal, Mode Fokus, dan Riwayat tetap berjalan normal.
3. Jalankan server:
   ```bash
   npm start
   ```
4. Buka di browser: `http://localhost:3001`
