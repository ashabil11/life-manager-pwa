# My Life Manager (PWA)

Aplikasi Progressive Web App (PWA) pribadi berbasis React, Vite, Tailwind CSS, dan Supabase untuk mengelola keuangan, agenda, servis, dan analisis.

## Persiapan Lokal

1. Salin file `.env.example` menjadi `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di `.env.local`.
3. Pasang dependensi dan jalankan server pengembangan:
   ```bash
   npm install
   npm run dev
   ```

## Build Produksi

```bash
npm run build
```
test
