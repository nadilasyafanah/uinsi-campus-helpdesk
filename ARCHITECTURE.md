# ARCHITECTURE.md — Cetak Biru Arsitektur 3-Tier

## 1. Pola Arsitektur
Sistem menerapkan **3-Tier Architecture** dengan pemisahan tanggung jawab (*Separation of Concerns*):
* **Tier 1 — Presentation Layer (`frontend/`):** Antarmuka pengguna berbasis HTML5, Bootstrap 5, dan Vanilla JavaScript (Fetch API) yang berkomunikasi murni melalui JSON REST API.
* **Tier 2 — Application & Business Logic Layer (`backend/app/`):** REST API menggunakan Python FastAPI yang dipisah menjadi:
  * `routers/`: Menangani HTTP request/response dan validasi skema.
  * `services/`: Menangani aturan bisnis, state machine, transaksi ACID, dan locking.
  * `models/` & `schemas/`: Definisi ORM database dan kontrak data Pydantic.
* **Tier 3 — Data Layer (`backend/helpdesk.db`):** Database relasional SQLite yang dikelola via SQLAlchemy ORM.

## 2. Struktur Direktori Proyek
```text
helpdesk-system/
├── REQUIREMENTS.md
├── ARCHITECTURE.md
├── RULES.md
├── TASKS.md
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── routers/
│   │   │   └── tickets.py
│   │   └── services/
│   │       └── ticket_service.py
│   └── requirements.txt
├── frontend/
│   ├── index.html          # Halaman Pelapor (Buat & Lacak Tiket)
│   ├── dashboard.html      # Halaman Dashboard Agen Helpdesk
│   └── js/
│       └── app.js
└── tests/
    └── test_concurrency.py # Skrip uji simulasi race condition