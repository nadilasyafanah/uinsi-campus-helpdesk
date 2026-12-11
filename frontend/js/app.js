const API_BASE_URL = "http://127.0.0.1:8000/api";
const ACTIVE_AGENT_STORAGE_KEY = "helpdeskActiveAgentId";

const STATUS_BADGE_MAP = {
  OPEN: "bg-primary-subtle text-primary border border-primary-subtle",
  IN_PROGRESS: "bg-warning-subtle text-warning-emphasis border border-warning-subtle",
  RESOLVED: "bg-success-subtle text-success border border-success-subtle",
  CLOSED: "bg-secondary-subtle text-secondary border border-secondary-subtle",
};

function escapeHtml(value) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDateTime(isoString) {
  if (!isoString) {
    return "-";
  }
  const date = new Date(isoString);
  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function renderStatusBadge(status) {
  const badgeClass =
    STATUS_BADGE_MAP[status] || "bg-light text-dark border";
  return `<span class="badge rounded-pill px-3 py-2 ${badgeClass}">${escapeHtml(status)}</span>`;
}

function showAlert(containerId, type, messageHtml) {
  const container = document.getElementById(containerId);
  if (!container) {
    return;
  }
  container.className = `alert alert-${type} alert-dismissible fade show`;
  container.innerHTML = `
    <div>${messageHtml}</div>
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Tutup"></button>
  `;
}

function hideAlert(containerId) {
  const container = document.getElementById(containerId);
  if (!container) {
    return;
  }
  container.className = "d-none";
  container.innerHTML = "";
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail =
      data && typeof data.detail === "string"
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((item) => item.msg).join("; ")
          : `Permintaan gagal (HTTP ${response.status})`;
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }

  return data;
}

/* ==================== REPORTER PORTAL (index.html) ==================== */

function initReporterPage() {
  const createForm = document.getElementById("createTicketForm");
  const trackForm = document.getElementById("trackTicketForm");

  if (createForm) {
    createForm.addEventListener("submit", handleCreateTicket);
  }
  if (trackForm) {
    trackForm.addEventListener("submit", handleTrackTicket);
  }
}

async function handleCreateTicket(event) {
  event.preventDefault();
  hideAlert("createTicketAlert");

  const payload = {
    reporter_name: document.getElementById("reporterName").value.trim(),
    reporter_contact: document.getElementById("reporterContact").value.trim(),
    category: document.getElementById("ticketCategory").value.trim(),
    title: document.getElementById("ticketTitle").value.trim(),
    description: document.getElementById("ticketDescription").value.trim(),
  };

  if (
    !payload.reporter_name ||
    !payload.reporter_contact ||
    !payload.category ||
    !payload.title ||
    !payload.description
  ) {
    showAlert(
      "createTicketAlert",
      "warning",
      "Semua kolom wajib diisi sebelum mengirim pengaduan."
    );
    return;
  }

  const submitBtn = document.getElementById("submitTicketBtn");
  submitBtn.disabled = true;

  try {
    const createdTicket = await apiRequest("/tickets", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    event.target.reset();
    showAlert(
      "createTicketAlert",
      "success",
      `<strong>Pengaduan berhasil dikirim!</strong><br />
       Nomor tiket unik Anda: <code class="fs-6 fw-bold">${escapeHtml(createdTicket.ticket_code)}</code><br />
       <small class="text-muted">Simpan kode ini untuk melacak progres penanganan tiket Anda.</small>`
    );

    const trackInput = document.getElementById("trackTicketCode");
    if (trackInput) {
      trackInput.value = createdTicket.ticket_code;
    }
  } catch (error) {
    showAlert(
      "createTicketAlert",
      "danger",
      `Gagal mengirim pengaduan: ${escapeHtml(error.message)}`
    );
  } finally {
    submitBtn.disabled = false;
  }
}

async function handleTrackTicket(event) {
  event.preventDefault();
  hideAlert("trackTicketAlert");

  const resultBox = document.getElementById("trackTicketResult");
  const ticketCode = document.getElementById("trackTicketCode").value.trim();

  if (!ticketCode) {
    showAlert("trackTicketAlert", "warning", "Masukkan kode tiket terlebih dahulu.");
    return;
  }

  try {
    const ticket = await apiRequest(`/tickets/${encodeURIComponent(ticketCode)}`);
    renderTrackedTicket(ticket);
    resultBox.classList.remove("d-none");
  } catch (error) {
    resultBox.classList.add("d-none");
    const alertType = error.status === 404 ? "warning" : "danger";
    const message =
      error.status === 404
        ? `Tiket dengan kode <strong>${escapeHtml(ticketCode)}</strong> tidak ditemukan.`
        : `Gagal melacak tiket: ${escapeHtml(error.message)}`;
    showAlert("trackTicketAlert", alertType, message);
  }
}

function renderTrackedTicket(ticket) {
  document.getElementById("resultTicketCode").textContent = ticket.ticket_code;
  document.getElementById("resultStatusBadge").innerHTML = renderStatusBadge(
    ticket.status
  );
  document.getElementById("resultTicketTitle").textContent = ticket.title;
  document.getElementById("resultTicketDescription").textContent =
    ticket.description;
  document.getElementById("resultReporter").textContent =
    `${ticket.reporter_name} (${ticket.reporter_contact})`;
  document.getElementById("resultCategory").textContent = ticket.category;
  document.getElementById("resultAgent").textContent = ticket.assigned_agent
    ? `${ticket.assigned_agent.name} (${ticket.assigned_agent.department})`
    : "Belum ditangani agen";
  document.getElementById("resultUpdatedAt").textContent = formatDateTime(
    ticket.updated_at
  );

  const resolutionBox = document.getElementById("resultResolutionBox");
  const resolutionNote = document.getElementById("resultResolutionNote");
  if (ticket.resolution_note) {
    resolutionNote.textContent = ticket.resolution_note;
    resolutionBox.classList.remove("d-none");
  } else {
    resolutionBox.classList.add("d-none");
  }

  const timelineContainer = document.getElementById("resultTimeline");
  const logs = ticket.logs || [];
  if (logs.length === 0) {
    timelineContainer.innerHTML =
      '<p class="text-muted small mb-0">Belum ada riwayat aktivitas.</p>';
    return;
  }

  timelineContainer.innerHTML = logs
    .map(
      (log) => `
      <div class="timeline-item">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-1">
          <strong class="small">${escapeHtml(log.action)} &rarr; ${escapeHtml(log.to_status)}</strong>
          <span class="text-muted small">${formatDateTime(log.created_at)}</span>
        </div>
        <div class="small text-muted">Oleh: ${escapeHtml(log.actor)}</div>
        ${log.note ? `<div class="small mt-1">${escapeHtml(log.note)}</div>` : ""}
      </div>
    `
    )
    .join("");
}

/* ==================== AGENT DASHBOARD (dashboard.html) ==================== */

let resolveModalInstance = null;

function initDashboardPage() {
  const agentSelect = document.getElementById("activeAgentSelect");
  const statusFilter = document.getElementById("statusFilterSelect");
  const refreshBtn = document.getElementById("refreshTicketsBtn");
  const resolveForm = document.getElementById("resolveTicketForm");
  const resolveModalEl = document.getElementById("resolveTicketModal");

  if (resolveModalEl && window.bootstrap) {
    resolveModalInstance = new bootstrap.Modal(resolveModalEl);
  }

  if (agentSelect) {
    agentSelect.addEventListener("change", () => {
      localStorage.setItem(ACTIVE_AGENT_STORAGE_KEY, agentSelect.value);
      loadTicketsTable();
    });
  }

  if (statusFilter) {
    statusFilter.addEventListener("change", loadTicketsTable);
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadTicketsTable);
  }

  if (resolveForm) {
    resolveForm.addEventListener("submit", handleResolveTicketSubmit);
  }

  loadAgents().then(loadTicketsTable);
}

function getActiveAgentId() {
  const select = document.getElementById("activeAgentSelect");
  const value = select ? Number(select.value) : 0;
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function loadAgents() {
  const select = document.getElementById("activeAgentSelect");
  if (!select) {
    return;
  }

  try {
    const agents = await apiRequest("/agents");
    if (agents.length === 0) {
      select.innerHTML = '<option value="">Tidak ada agen tersedia</option>';
      return;
    }

    const savedId = localStorage.getItem(ACTIVE_AGENT_STORAGE_KEY);
    select.innerHTML = agents
      .map(
        (agent) =>
          `<option value="${agent.id}">${escapeHtml(agent.name)} — ${escapeHtml(agent.department)}</option>`
      )
      .join("");

    if (savedId && agents.some((a) => String(a.id) === savedId)) {
      select.value = savedId;
    } else {
      localStorage.setItem(ACTIVE_AGENT_STORAGE_KEY, select.value);
    }
  } catch (error) {
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal memuat daftar agen: ${escapeHtml(error.message)}`
    );
  }
}

async function loadTicketsTable() {
  const tableBody = document.getElementById("ticketsTableBody");
  const statusFilter = document.getElementById("statusFilterSelect")?.value || "";
  if (!tableBody) {
    return;
  }

  const query = statusFilter
    ? `/tickets?status=${encodeURIComponent(statusFilter)}`
    : "/tickets";

  try {
    const tickets = await apiRequest(query);
    if (tickets.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="text-center text-muted py-4">
            Tidak ada tiket untuk filter yang dipilih.
          </td>
        </tr>
      `;
      return;
    }

    const activeAgentId = getActiveAgentId();
    tableBody.innerHTML = tickets
      .map((ticket) => renderTicketRow(ticket, activeAgentId))
      .join("");
  } catch (error) {
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal memuat daftar tiket: ${escapeHtml(error.message)}`
    );
  }
}

function renderTicketRow(ticket, activeAgentId) {
  const isOwner =
    activeAgentId !== null && ticket.assigned_agent_id === activeAgentId;
  const agentName = ticket.assigned_agent
    ? escapeHtml(ticket.assigned_agent.name)
    : '<span class="text-muted fst-italic">Belum diklaim</span>';

  let actionHtml = '<span class="text-muted small">Selesai</span>';

  if (ticket.status === "OPEN") {
    actionHtml = `
      <button
        type="button"
        class="btn btn-sm btn-pastel-primary"
        onclick="claimTicket(${ticket.id})"
      >
        <i class="bi bi-hand-index-thumb me-1"></i>Ambil Tiket
      </button>
    `;
  } else if (ticket.status === "IN_PROGRESS") {
    actionHtml = isOwner
      ? `
        <button
          type="button"
          class="btn btn-sm btn-success"
          onclick="openResolveModal(${ticket.id}, '${escapeHtml(ticket.ticket_code)}')"
        >
          <i class="bi bi-check2-circle me-1"></i>Selesaikan
        </button>
      `
      : '<span class="badge bg-light text-muted border">Ditangani agen lain</span>';
  } else if (ticket.status === "RESOLVED") {
    actionHtml = isOwner
      ? `
        <button
          type="button"
          class="btn btn-sm btn-outline-secondary"
          onclick="closeTicket(${ticket.id})"
        >
          <i class="bi bi-archive me-1"></i>Tutup Tiket
        </button>
      `
      : '<span class="badge bg-light text-muted border">Menunggu penutupan</span>';
  }

  return `
    <tr>
      <td><code class="fw-semibold">${escapeHtml(ticket.ticket_code)}</code></td>
      <td>
        <div class="fw-semibold">${escapeHtml(ticket.title)}</div>
        <div class="small text-muted text-truncate" style="max-width: 260px;">
          ${escapeHtml(ticket.description)}
        </div>
      </td>
      <td>
        <div>${escapeHtml(ticket.reporter_name)}</div>
        <div class="small text-muted">${escapeHtml(ticket.reporter_contact)}</div>
      </td>
      <td>${escapeHtml(ticket.category)}</td>
      <td>${renderStatusBadge(ticket.status)}</td>
      <td>${agentName}</td>
      <td class="text-end">${actionHtml}</td>
    </tr>
  `;
}

async function claimTicket(ticketId) {
  hideAlert("dashboardAlert");
  const agentId = getActiveAgentId();
  if (!agentId) {
    showAlert("dashboardAlert", "warning", "Pilih agen aktif terlebih dahulu.");
    return;
  }

  try {
    const updated = await apiRequest(`/tickets/${ticketId}/claim`, {
      method: "POST",
      body: JSON.stringify({ agent_id: agentId }),
    });
    showAlert(
      "dashboardAlert",
      "success",
      `Tiket <strong>${escapeHtml(updated.ticket_code)}</strong> berhasil Anda klaim (status: <strong>IN_PROGRESS</strong>).`
    );
    await loadTicketsTable();
  } catch (error) {
    if (error.status === 409) {
      showAlert(
        "dashboardAlert",
        "danger",
        `<strong>Konflik Klaim (HTTP 409 Conflict):</strong> Tiket ini baru saja diambil oleh agen lain. Daftar antrean akan dimuat ulang.`
      );
      await loadTicketsTable();
      return;
    }
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal mengklaim tiket: ${escapeHtml(error.message)}`
    );
  }
}

function openResolveModal(ticketId, ticketCode) {
  hideAlert("resolveModalAlert");
  document.getElementById("resolveTicketId").value = ticketId;
  document.getElementById("resolveTicketCodeLabel").textContent = ticketCode;
  document.getElementById("resolutionNoteInput").value = "";
  if (resolveModalInstance) {
    resolveModalInstance.show();
  }
}

async function handleResolveTicketSubmit(event) {
  event.preventDefault();
  hideAlert("resolveModalAlert");

  const ticketId = Number(document.getElementById("resolveTicketId").value);
  const resolutionNote = document
    .getElementById("resolutionNoteInput")
    .value.trim();
  const agentId = getActiveAgentId();

  if (!agentId) {
    showAlert("resolveModalAlert", "warning", "Pilih agen aktif terlebih dahulu.");
    return;
  }
  if (resolutionNote.length < 5) {
    showAlert(
      "resolveModalAlert",
      "warning",
      "Catatan penyelesaian minimal 5 karakter."
    );
    return;
  }

  try {
    const updated = await apiRequest(`/tickets/${ticketId}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        agent_id: agentId,
        status: "RESOLVED",
        resolution_note: resolutionNote,
      }),
    });

    if (resolveModalInstance) {
      resolveModalInstance.hide();
    }
    showAlert(
      "dashboardAlert",
      "success",
      `Tiket <strong>${escapeHtml(updated.ticket_code)}</strong> berhasil diperbarui ke status <strong>RESOLVED</strong>.`
    );
    await loadTicketsTable();
  } catch (error) {
    showAlert(
      "resolveModalAlert",
      "danger",
      `Gagal memperbarui status: ${escapeHtml(error.message)}`
    );
  }
}

async function closeTicket(ticketId) {
  hideAlert("dashboardAlert");
  const agentId = getActiveAgentId();
  if (!agentId) {
    showAlert("dashboardAlert", "warning", "Pilih agen aktif terlebih dahulu.");
    return;
  }

  try {
    const updated = await apiRequest(`/tickets/${ticketId}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        agent_id: agentId,
        status: "CLOSED",
      }),
    });
    showAlert(
      "dashboardAlert",
      "success",
      `Tiket <strong>${escapeHtml(updated.ticket_code)}</strong> telah ditutup (<strong>CLOSED</strong>).`
    );
    await loadTicketsTable();
  } catch (error) {
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal menutup tiket: ${escapeHtml(error.message)}`
    );
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;
  if (page === "reporter") {
    initReporterPage();
  } else if (page === "dashboard") {
    initDashboardPage();
  }
});
