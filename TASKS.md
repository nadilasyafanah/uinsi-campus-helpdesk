# TASKS.md — Rencana Eksekusi Bertahap (Sprint Backlog)

## Fase 1: Setup Proyek & Layer Database
- [x] Inisialisasi struktur folder `backend/`, `frontend/`, dan `tests/` sesuai `ARCHITECTURE.md`.
- [x] Buat `backend/requirements.txt` berisi `fastapi`, `uvicorn`, `sqlalchemy`, `pydantic`, dan `httpx`.
- [x] Konfigurasi koneksi SQLite di `backend/app/database.py`.
- [x] Implementasikan model ORM (`Agent`, `Ticket`, `TicketLog`) di `backend/app/models.py` lengkap dengan kolom `version` untuk concurrency control.
- [x] Buat fungsi *seeding* otomatis saat startup aplikasi agar tersedia minimal 3 data agen helpdesk default (misal: "Andi Pratama", "Budi Santoso", "Citra Lestari").

## Fase 2: Business Logic & REST API Endpoints
- [x] Definisikan skema request dan response Pydantic di `backend/app/schemas.py`.
- [x] Implementasikan `ticket_service.py` dengan logika:
  - [x] Pembuatan tiket baru + generator `ticket_code` unik + pencatatan log awal.
  - [x] Klaim tiket menggunakan *atomic conditional update* (`version` check) yang memicu `HTTP 409 Conflict` bila terjadi tabrakan.
  - [x] Validasi transisi *State Machine* (`OPEN` -> `IN_PROGRESS` -> `RESOLVED` -> `CLOSED`) yang memicu `HTTP 400 Bad Request` jika melompat.
- [x] Buat endpoint REST API di `backend/app/routers/tickets.py` dan hubungkan ke `backend/app/main.py` dengan konfigurasi CORS.
- [x] Verifikasi seluruh endpoint melalui Swagger UI (`/docs`).

## Fase 3: Antarmuka Pengguna (Frontend 3-Tier)
- [ ] Buat `frontend/index.html` dengan Bootstrap 5 (tema pastel/bersih) berisi tab/bagian:
  - [ ] Form Pengajuan Keluhan Baru (menampilkan alert nomor tiket unik setelah berhasil submit).
  - [ ] Pencarian & Pelacakan Status Tiket (menampilkan badge status dan timeline riwayat `ticket_logs`).
- [ ] Buat `frontend/dashboard.html` untuk Agen Helpdesk:
  - [ ] Dropdown pemilihan identitas Agen yang sedang aktif login/bertugas.
  - [ ] Tabel daftar tiket masuk dengan filter status.
  - [ ] Tombol "Ambil Tiket" pada tiket `OPEN` dengan penanganan alert error yang jelas jika menerima `HTTP 409 Conflict`.
  - [ ] Modal/Form update status ke `RESOLVED` (dengan catatan penyelesaian) dan `CLOSED`.
- [ ] Hubungkan seluruh interaksi UI ke REST API menggunakan `frontend/js/app.js`.

## Fase 4: Pengujian Edge Case & Concurrency (The 30% Hard Problem)
- [ ] Buat skrip `tests/test_concurrency.py` menggunakan `asyncio` dan `httpx.AsyncClient`.
- [ ] Skenario 1: Buat 1 tiket baru via API, lalu tembakkan 5 request `POST /claim` secara bersamaan dari 5 agen berbeda. Pastikan hasil cetakan terminal membuktikan tepat 1 request sukses (`200`) dan 4 request ditolak (`409`).
- [ ] Skenario 2: Uji coba transisi status ilegal (`OPEN` langsung ke `CLOSED`) dan pastikan API mengembalikan status `400`.
- [ ] Perbarui seluruh checklist di `TASKS.md` setelah pengujian berhasil.