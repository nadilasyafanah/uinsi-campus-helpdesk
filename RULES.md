# RULES.md — Standar Kode & Aturan Wajib (Guardrails)

1. Strict Separation of Concerns:
   - File di backend/app/routers/ DILARANG melakukan query database (db.query(...)) secara langsung. Semua interaksi database dan logika bisnis wajib diletakkan di backend/app/services/ticket_service.py.
2. Transaksi ACID & Anti-Race Condition (Wajib):
   - Operasi klaim tiket (claim_ticket) wajib dijalankan dalam satu transaksi atomik.
   - Wajib menerapkan Optimistic Concurrency Control menggunakan kolom version pada tabel tickets (melakukan UPDATE tickets SET assigned_agent_id = :agent_id, status = 'IN_PROGRESS', version = version + 1 WHERE id = :id AND status = 'OPEN' AND version = :current_version).
   - Jika jumlah baris yang terpengaruh (rowcount) sama dengan 0 karena tiket sudah diambil agen lain, transaksi wajib di-rollback dan sistem harus melempar exception yang menghasilkan HTTP 409 Conflict.
3. Aturan State Machine Status Tiket:
   - Transisi status yang sah hanya boleh bergerak maju secara berurutan:
     - OPEN -> IN_PROGRESS (hanya melalui endpoint /claim)
     - IN_PROGRESS -> RESOLVED (wajib mengisi resolution_note minimal 5 karakter)
     - RESOLVED -> CLOSED
   - Segala bentuk transisi di luar urutan di atas (misal OPEN -> RESOLVED, OPEN -> CLOSED, atau mengubah tiket yang sudah CLOSED) wajib ditolak dengan HTTP 400 Bad Request.
4. Otorisasi Agen Pemegang Tiket:
   - Hanya agen yang terdaftar di assigned_agent_id pada tiket tersebut yang diizinkan mengubah status tiketnya. Jika agen lain mencoba mengubah status tiket milik rekannya, tolak dengan HTTP 403 Forbidden.
5. Clean Code & Penamaan:
   - Gunakan type hints Python di seluruh fungsi service dan router.
   - Gunakan nama variabel dan fungsi berbahasa Inggris yang deskriptif (snake_case untuk Python, camelCase untuk JavaScript).
   - Aktifkan CORS di FastAPI agar frontend/ dapat mengakses API tanpa terblokir browser.