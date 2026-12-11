import asyncio
import os
import sys

import httpx

BASE_URL = os.getenv("HELPDESK_API_URL", "http://127.0.0.1:8000")


async def run_scenario_1_concurrent_claim(client: httpx.AsyncClient) -> None:
    """
    Skenario 1:
    Buat 1 tiket baru via API, lalu tembakkan 5 request POST /claim secara
    bersamaan dari 5 agen berbeda. Pastikan tepat 1 sukses (200) dan 4 ditolak (409).
    """
    print("\n=== Skenario 1: Uji Concurrency / Race Condition (5 Agen Klaim Bersamaan) ===")

    agents_res = await client.get("/api/agents")
    assert agents_res.status_code == 200, f"Gagal mengambil agen: {agents_res.text}"
    agents = agents_res.json()
    assert len(agents) >= 5, f"Minimal 5 agen dibutuhkan untuk uji ini, ditemukan {len(agents)}"
    selected_agents = agents[:5]

    create_res = await client.post(
        "/api/tickets",
        json={
            "reporter_name": "Budi Uji Concurrency",
            "reporter_contact": "budi.test@example.com",
            "category": "Jaringan & Internet",
            "title": "Uji Race Condition Klaim Tiket",
            "description": "Simulasi 5 agen mengklaim tiket yang sama pada waktu bersamaan.",
        },
    )
    assert create_res.status_code == 201, f"Gagal membuat tiket: {create_res.text}"
    ticket = create_res.json()
    ticket_id = ticket["id"]
    print(f"Tiket uji dibuat: {ticket['ticket_code']} (id={ticket_id}, status={ticket['status']})")

    async def claim_as_agent(agent: dict) -> tuple[int, str, int, str]:
        resp = await client.post(
            f"/api/tickets/{ticket_id}/claim",
            json={"agent_id": agent["id"]},
        )
        return agent["id"], agent["name"], resp.status_code, resp.text

    results = await asyncio.gather(*(claim_as_agent(agent) for agent in selected_agents))

    status_codes = [status_code for _, _, status_code, _ in results]
    for agent_id, agent_name, status_code, body in results:
        print(f"  -> Agen #{agent_id} ({agent_name}): HTTP {status_code}")

    success_count = status_codes.count(200)
    conflict_count = status_codes.count(409)
    print(f"Ringkasan Klaim: 200 OK = {success_count}, 409 Conflict = {conflict_count}")

    assert success_count == 1, f"Harus tepat 1 request 200 OK, aktual: {status_codes}"
    assert conflict_count == 4, f"Harus tepat 4 request 409 Conflict, aktual: {status_codes}"
    print("PASS Skenario 1: Optimistic locking mencegah race condition dengan tepat 1x 200 dan 4x 409.")


async def run_scenario_2_illegal_state_transition(client: httpx.AsyncClient) -> None:
    """
    Skenario 2:
    Uji coba transisi status ilegal (OPEN langsung ke CLOSED) dan pastikan API
    mengembalikan HTTP 400 Bad Request.
    """
    print("\n=== Skenario 2: Uji Pelanggaran State Machine (OPEN -> CLOSED) ===")

    agents_res = await client.get("/api/agents")
    assert agents_res.status_code == 200
    first_agent = agents_res.json()[0]

    create_res = await client.post(
        "/api/tickets",
        json={
            "reporter_name": "Siti Uji State Machine",
            "reporter_contact": "siti.test@example.com",
            "category": "Aplikasi & Sistem",
            "title": "Uji Transisi Ilegal OPEN ke CLOSED",
            "description": "Memastikan tiket OPEN tidak bisa langsung ditutup.",
        },
    )
    assert create_res.status_code == 201, f"Gagal membuat tiket: {create_res.text}"
    ticket = create_res.json()
    ticket_id = ticket["id"]
    print(f"Tiket uji dibuat: {ticket['ticket_code']} (id={ticket_id}, status={ticket['status']})")

    patch_res = await client.patch(
        f"/api/tickets/{ticket_id}/status",
        json={
            "agent_id": first_agent["id"],
            "status": "CLOSED",
        },
    )
    print(f"  -> PATCH OPEN -> CLOSED: HTTP {patch_res.status_code} ({patch_res.json().get('detail')})")
    assert patch_res.status_code == 400, (
        f"Harus mengembalikan HTTP 400 Bad Request, aktual: {patch_res.status_code}"
    )

    not_found_res = await client.get("/api/tickets/TKT-SALAH")
    print(f"  -> GET /api/tickets/TKT-SALAH: HTTP {not_found_res.status_code}")
    assert not_found_res.status_code == 404

    print("PASS Skenario 2: Pelanggaran State Machine ditolak dengan HTTP 400 Bad Request.")


async def main() -> int:
    async with httpx.AsyncClient(base_url=BASE_URL, timeout=15.0) as client:
        await run_scenario_1_concurrent_claim(client)
        await run_scenario_2_illegal_state_transition(client)
    print("\nSEMUA PENGUJIAN CONCURRENCY & EDGE CASE BERHASIL (PASS).")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
