# REQUIREMENTS.md — Sistem Helpdesk dan Pengaduan Layanan

## 1. Tujuan Sistem
Membangun aplikasi web **Helpdesk dan Pengaduan Layanan** berbasis arsitektur 3-Tier yang memfasilitasi pengguna/pelapor untuk mengajukan tiket keluhan secara terstruktur, melacak progres penanganan secara real-time, serta memungkinkan agen helpdesk mengelola antrean tiket secara aman tanpa tabrakan klaim (*race condition*).

## 2. Aktor Pengguna
1. **Pelapor (User/Publik):** Mengajukan laporan keluhan baru dan memantau status tiket menggunakan nomor tiket unik.
2. **Agen Helpdesk (Staff):** Melihat daftar tiket masuk, mengklaim tiket untuk ditangani, memperbarui status tiket sesuai alur yang sah, dan menambahkan catatan penyelesaian.

## 3. Functional Requirements (FR)
* **FR-01 (Pengajuan Tiket):** Pelapor dapat mengisi form pengaduan (Nama Pelapor, Kontak/Email, Kategori Layanan, Judul Keluhan, Deskripsi Detail). Sistem otomatis menghasilkan `ticket_code` unik (misal: `TKT-20261204-XXXX`) dengan status awal `OPEN`.
* **FR-02 (Pelacakan Tiket):** Pelapor dapat mencari tiket berdasarkan `ticket_code` dan melihat status terkini, nama agen yang menangani, serta riwayat log aktivitas tiket.
* **FR-03 (Dashboard Antrean Agen):** Agen dapat melihat seluruh daftar tiket beserta filter status (`OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`).
* **FR-04 (Klaim Tiket / Assignment):** Agen dapat mengklaim tiket berstatus `OPEN` untuk ditangani. Sistem mengikat tiket ke `agent_id` tersebut dan mengubah status menjadi `IN_PROGRESS`.
* **FR-05 (Transisi Status & Catatan Penyelesaian):** Agen yang memegang tiket dapat memperbarui status tiket sesuai *State Machine* yang diizinkan dan wajib menyertakan catatan penyelesaian saat mengubah status ke `RESOLVED`.
* **FR-06 (Audit Log Otomatis):** Setiap pembuatan tiket, klaim agen, dan perubahan status wajib tercatat secara otomatis di tabel riwayat (`ticket_logs`).

## 4. Non-Functional Requirements (NFR)
* **NFR-01 (Concurrency & Data Integrity):** Sistem harus mencegah *race condition* ketika dua atau lebih agen mengklaim tiket yang sama pada milidetik bersamaan. Hanya satu agen yang berhasil; agen lain wajib ditolak dengan respons `HTTP 409 Conflict`.
* **NFR-02 (Validasi Input & Keamanan):** Seluruh input API wajib divalidasi menggunakan skema ketat (Pydantic) untuk mencegah data kosong atau tipe data salah (`HTTP 422` / `HTTP 400`).
* **NFR-03 (Arsitektur 3-Tier):** Pemisahan tegas antara Presentation Layer (HTML/JS), Business Logic & REST API Layer (FastAPI), dan Data Access Layer (SQLite/SQLAlchemy).

## 5. Acceptance Criteria (Kriteria Kelulusan Pengujian)
1. **AC-01 (Happy Path Buat Tiket):** Mengirim POST `/api/tickets` dengan data valid mengembalikan `HTTP 201 Created` beserta `ticket_code` dan status `OPEN`.
2. **AC-02 (Edge Case Tiket Tidak Ditemukan):** Mengirim GET `/api/tickets/TKT-SALAH` mengembalikan `HTTP 404 Not Found`.
3. **AC-03 (Edge Case Race Condition Klaim):** Simulasi 5 request POST `/api/tickets/{id}/claim` secara bersamaan dari agen berbeda menghasilkan tepat **1 respons `HTTP 200 OK`** dan **4 respons `HTTP 409 Conflict`**.
4. **AC-04 (Edge Case Pelanggaran State Machine):** Mengubah tiket berstatus `OPEN` langsung menjadi `CLOSED` (melompati `IN_PROGRESS` dan `RESOLVED`) ditolak dengan `HTTP 400 Bad Request`.