const API_BASE_URL = "http://127.0.0.1:8000/api";
const ACTIVE_AGENT_STORAGE_KEY = "helpdeskActiveAgentId";
const AGENT_AUTH_STORAGE_KEY = "helpdeskAgentAuthenticated";
const AGENT_ACCESS_PIN = "2026";

const STATUS_BADGE_MAP = {
  OPEN: "bg-primary-subtle text-primary border border-primary-subtle",
  IN_PROGRESS: "bg-warning-subtle text-warning-emphasis border border-warning-subtle",
  RESOLVED: "bg-success-subtle text-success border border-success-subtle",
  CLOSED: "bg-secondary-subtle text-secondary border border-secondary-subtle",
};

let resolveModalInstance = null;
let dashboardDataLoaded = false;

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
  return `<span class="badge rounded-pill px-3 py-2 status-pill ${badgeClass}">${escapeHtml(status)}</span>`;
}

function getSlaStatus(ticket) {
  if (ticket.status === "RESOLVED" || ticket.status === "CLOSED") {
    return {
      label: "Sesuai SLA",
      badgeClass: "bg-success-subtle text-success border border-success-subtle",
      icon: "bi-check-circle-fill",
    };
  }

  const createdMs = new Date(ticket.created_at).getTime();
  const elapsedMinutes = Number.isFinite(createdMs)
    ? Math.max(0, (Date.now() - createdMs) / 60000)
    : 0;

  if (ticket.status === "OPEN") {
    if (elapsedMinutes <= 15) {
      return {
        label: "Sesuai SLA",
        badgeClass: "bg-success-subtle text-success border border-success-subtle",
        icon: "bi-clock-fill",
      };
    }
    return {
      label: "Perhatian SLA (OPEN)",
      badgeClass: "bg-warning-subtle text-warning-emphasis border border-warning-subtle",
      icon: "bi-exclamation-triangle-fill",
    };
  }

  if (elapsedMinutes <= 240) {
    return {
      label: "Sesuai SLA",
      badgeClass: "bg-success-subtle text-success border border-success-subtle",
      icon: "bi-clock-fill",
    };
  }

  return {
    label: "Perhatian SLA",
    badgeClass: "bg-warning-subtle text-warning-emphasis border border-warning-subtle",
    icon: "bi-exclamation-triangle-fill",
  };
}

function renderSlaBadge(ticket) {
  const sla = getSlaStatus(ticket);
  return `<span class="badge rounded-pill px-2 py-1 status-pill ${sla.badgeClass}"><i class="bi ${sla.icon} me-1"></i>${escapeHtml(sla.label)}</span>`;
}

/* ==================== ANIMATIONS (GSAP ENTRANCE ONLY) ==================== */

function initEntranceAnimations() {
  if (typeof gsap === "undefined") {
    return;
  }

  const heroTargets = document.querySelectorAll(".hero-stagger");
  if (heroTargets.length > 0) {
    gsap.from(heroTargets, {
      y: 18,
      opacity: 0,
      duration: 0.55,
      stagger: 0.08,
      ease: "power2.out",
      clearProps: "transform,willChange",
    });
  }

  const revealTargets = document.querySelectorAll(".scroll-reveal");
  if (revealTargets.length > 0) {
    gsap.from(revealTargets, {
      y: 16,
      opacity: 0,
      duration: 0.5,
      stagger: 0.06,
      delay: 0.12,
      ease: "power2.out",
      clearProps: "transform,willChange",
    });
  }
}

function showToast(type, title, message) {
  const container = document.getElementById("toastContainer");
  if (!container) {
    return;
  }

  const toastEl = document.createElement("div");
  toastEl.className = `toast-glass toast-${type}`;
  toastEl.innerHTML = `
    <div class="d-flex justify-content-between align-items-start gap-2">
      <div>
        <strong class="small d-block">${escapeHtml(title)}</strong>
        <span class="small text-muted">${escapeHtml(message)}</span>
      </div>
      <button type="button" class="btn-close btn-sm" aria-label="Tutup"></button>
    </div>
  `;

  const closeBtn = toastEl.querySelector(".btn-close");
  const removeToast = () => {
    if (typeof gsap !== "undefined") {
      gsap.to(toastEl, {
        x: 30,
        opacity: 0,
        duration: 0.25,
        onComplete: () => toastEl.remove(),
      });
    } else {
      toastEl.remove();
    }
  };

  closeBtn.addEventListener("click", removeToast);
  container.appendChild(toastEl);

  if (typeof gsap !== "undefined") {
    gsap.from(toastEl, {
      x: 40,
      opacity: 0,
      duration: 0.35,
      ease: "power2.out",
    });
  }

  setTimeout(() => {
    if (toastEl.isConnected) {
      removeToast();
    }
  }, 4500);
}

function showAlert(containerId, type, messageHtml) {
  const container = document.getElementById(containerId);
  if (!container) {
    return;
  }
  container.className = `alert alert-${type} alert-dismissible fade show rounded-4`;
  container.innerHTML = `
    <div>${messageHtml}</div>
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Tutup"></button>
  `;

  if (typeof gsap !== "undefined") {
    gsap.fromTo(
      container,
      { y: -8, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.3, ease: "power2.out" }
    );
  }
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

async function copyTicketCode(ticketCode, buttonEl) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(ticketCode);
    } else {
      const tempInput = document.createElement("input");
      tempInput.value = ticketCode;
      document.body.appendChild(tempInput);
      tempInput.select();
      document.execCommand("copy");
      tempInput.remove();
    }

    if (buttonEl) {
      buttonEl.innerHTML = '<i class="bi bi-check2 me-1"></i>Tersalin!';
      setTimeout(() => {
        buttonEl.innerHTML = '<i class="bi bi-clipboard me-1"></i>Salin Kode Tiket';
      }, 2000);
    }
    showToast("success", "Kode Tiket Disalin", `${ticketCode} siap ditempel.`);
  } catch {
    showToast("warning", "Gagal Menyalin", "Silakan salin kode tiket secara manual.");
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
      `<div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
         <div>
           <strong>Pengaduan berhasil dikirim!</strong><br />
           Nomor tiket unik Anda: <code class="fs-6 fw-bold">${escapeHtml(createdTicket.ticket_code)}</code>
         </div>
         <button
           type="button"
           class="btn btn-sm btn-outline-success"
           onclick="copyTicketCode('${escapeHtml(createdTicket.ticket_code)}', this)"
         >
           <i class="bi bi-clipboard me-1"></i>Salin Kode Tiket
         </button>
       </div>
       <small class="text-muted d-block mt-1">Simpan kode ini untuk melacak progres penanganan tiket Anda.</small>`
    );
    showToast("success", "Tiket Terkirim", `Kode: ${createdTicket.ticket_code}`);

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
    showToast("danger", "Pengiriman Gagal", error.message);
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

    if (typeof gsap !== "undefined") {
      gsap.fromTo(
        resultBox,
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.4, ease: "power2.out" }
      );
    }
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
  const slaBadgeEl = document.getElementById("resultSlaBadge");
  if (slaBadgeEl) {
    slaBadgeEl.innerHTML = renderSlaBadge(ticket);
  }
  document.getElementById("resultTicketTitle").textContent = ticket.title;
  document.getElementById("resultTicketDescription").textContent =
    ticket.description;
  document.getElementById("resultReporter").textContent =
    `${ticket.reporter_name} (${ticket.reporter_contact})`;
  document.getElementById("resultCategory").textContent = ticket.category;
  document.getElementById("resultAgent").textContent = ticket.assigned_agent
    ? `${ticket.assigned_agent.name} (${ticket.assigned_agent.department})`
    : "Belum ditangani agen";
  const createdEl = document.getElementById("resultCreatedAt");
  if (createdEl) {
    createdEl.textContent = formatDateTime(ticket.created_at);
  }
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

function isAgentAuthenticated() {
  return sessionStorage.getItem(AGENT_AUTH_STORAGE_KEY) === "true";
}

function lockDashboardGate() {
  const overlay = document.getElementById("agentPinGateOverlay");
  const wrapper = document.getElementById("dashboardWrapper");
  const pinInput = document.getElementById("agentPinInput");
  const pinError = document.getElementById("pinGateError");

  if (wrapper) {
    wrapper.classList.add("dashboard-locked");
  }
  if (pinError) {
    pinError.classList.add("d-none");
    pinError.textContent = "";
  }
  if (pinInput) {
    pinInput.value = "";
  }
  if (overlay) {
    overlay.classList.remove("d-none");
    if (typeof gsap !== "undefined") {
      gsap.fromTo(
        overlay,
        { opacity: 0 },
        { opacity: 1, duration: 0.25, ease: "power2.out" }
      );
    }
  }
  if (pinInput) {
    setTimeout(() => pinInput.focus(), 100);
  }
}

function unlockDashboardGate() {
  const overlay = document.getElementById("agentPinGateOverlay");
  const wrapper = document.getElementById("dashboardWrapper");

  if (wrapper) {
    wrapper.classList.remove("dashboard-locked");
  }

  const finishUnlock = () => {
    if (overlay) {
      overlay.classList.add("d-none");
    }
    if (!dashboardDataLoaded) {
      dashboardDataLoaded = true;
      loadAgents().then(loadTicketsTable);
    } else {
      loadTicketsTable();
    }
  };

  if (overlay && typeof gsap !== "undefined" && !overlay.classList.contains("d-none")) {
    gsap.to(overlay, {
      opacity: 0,
      duration: 0.25,
      ease: "power2.in",
      onComplete: finishUnlock,
    });
  } else {
    finishUnlock();
  }
}

function handleAgentPinSubmit(event) {
  event.preventDefault();
  const pinInput = document.getElementById("agentPinInput");
  const pinError = document.getElementById("pinGateError");
  const pinCard = document.getElementById("pinGateCard");
  const enteredPin = pinInput ? pinInput.value.trim() : "";

  if (enteredPin === AGENT_ACCESS_PIN) {
    sessionStorage.setItem(AGENT_AUTH_STORAGE_KEY, "true");
    if (pinError) {
      pinError.classList.add("d-none");
    }
    unlockDashboardGate();
    showToast("success", "Akses Diterima", "Selamat bertugas di Dashboard Agen.");
    return;
  }

  if (pinError) {
    pinError.textContent = "PIN petugas tidak valid. Silakan coba lagi.";
    pinError.classList.remove("d-none");
  }
  if (pinInput) {
    pinInput.value = "";
    pinInput.focus();
  }
  if (pinCard && typeof gsap !== "undefined") {
    gsap.fromTo(
      pinCard,
      { x: -10 },
      {
        x: 10,
        duration: 0.06,
        repeat: 5,
        yoyo: true,
        ease: "power1.inOut",
        onComplete: () => gsap.set(pinCard, { x: 0 }),
      }
    );
  }
}

function initDashboardPage() {
  const agentSelect = document.getElementById("activeAgentSelect");
  const statusFilter = document.getElementById("statusFilterSelect");
  const refreshBtn = document.getElementById("refreshTicketsBtn");
  const resolveForm = document.getElementById("resolveTicketForm");
  const resolveModalEl = document.getElementById("resolveTicketModal");
  const pinForm = document.getElementById("agentPinForm");
  const lockAgentBtn = document.getElementById("lockAgentBtn");

  if (resolveModalEl && window.bootstrap) {
    resolveModalInstance = new bootstrap.Modal(resolveModalEl);
  }

  if (pinForm) {
    pinForm.addEventListener("submit", handleAgentPinSubmit);
  }

  if (lockAgentBtn) {
    lockAgentBtn.addEventListener("click", () => {
      sessionStorage.removeItem(AGENT_AUTH_STORAGE_KEY);
      lockDashboardGate();
      showToast("warning", "Dashboard Dikunci", "Sesi agen telah dikunci.");
    });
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

  if (isAgentAuthenticated()) {
    unlockDashboardGate();
  } else {
    lockDashboardGate();
  }
}

function getActiveAgentId() {
  const select = document.getElementById("activeAgentSelect");
  const value = select ? Number(select.value) : 0;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function updateDashboardStats(allTickets) {
  const totalCount = allTickets.length;
  const openCount = allTickets.filter((t) => t.status === "OPEN").length;
  const inProgressCount = allTickets.filter((t) => t.status === "IN_PROGRESS").length;
  const completedCount = allTickets.filter(
    (t) => t.status === "RESOLVED" || t.status === "CLOSED"
  ).length;

  const setStat = (elementId, value) => {
    const el = document.getElementById(elementId);
    if (el) {
      el.textContent = String(value);
    }
  };

  setStat("statTotalTickets", totalCount);
  setStat("statOpenTickets", openCount);
  setStat("statInProgressTickets", inProgressCount);
  setStat("statCompletedTickets", completedCount);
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

  try {
    const allTickets = await apiRequest("/tickets");
    updateDashboardStats(allTickets);

    const filteredTickets = statusFilter
      ? allTickets.filter((ticket) => ticket.status === statusFilter)
      : allTickets;

    if (filteredTickets.length === 0) {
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
    tableBody.innerHTML = filteredTickets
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
        class="btn btn-sm btn-coral"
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
          class="btn btn-sm btn-outline-plum"
          onclick="closeTicket(${ticket.id})"
        >
          <i class="bi bi-archive me-1"></i>Tutup Tiket
        </button>
      `
      : '<span class="badge bg-light text-muted border">Menunggu penutupan</span>';
  }

  return `
    <tr>
      <td>
        <code class="fw-semibold d-block">${escapeHtml(ticket.ticket_code)}</code>
        <small class="text-muted">${formatDateTime(ticket.created_at)}</small>
      </td>
      <td>
        <div class="fw-semibold">${escapeHtml(ticket.title)}</div>
        <div class="small text-muted text-truncate" style="max-width: 240px;">
          ${escapeHtml(ticket.description)}
        </div>
      </td>
      <td>
        <div>${escapeHtml(ticket.reporter_name)}</div>
        <div class="small text-muted">${escapeHtml(ticket.reporter_contact)}</div>
      </td>
      <td>${escapeHtml(ticket.category)}</td>
      <td>
        <div class="d-flex flex-column align-items-start gap-1">
          ${renderStatusBadge(ticket.status)}
          ${renderSlaBadge(ticket)}
        </div>
      </td>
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
    showToast("success", "Tiket Diklaim", `${updated.ticket_code} sedang Anda tangani.`);
    await loadTicketsTable();
  } catch (error) {
    if (error.status === 409) {
      showAlert(
        "dashboardAlert",
        "danger",
        `<strong>Konflik Klaim (HTTP 409 Conflict):</strong> Tiket ini baru saja diambil oleh agen lain. Daftar antrean akan dimuat ulang.`
      );
      showToast("danger", "HTTP 409 Conflict", "Tiket sudah diklaim agen lain.");
      await loadTicketsTable();
      return;
    }
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal mengklaim tiket: ${escapeHtml(error.message)}`
    );
    showToast("danger", "Klaim Gagal", error.message);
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
    showToast("success", "Tiket Diselesaikan", `${updated.ticket_code} -> RESOLVED`);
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
    showToast("success", "Tiket Ditutup", `${updated.ticket_code} -> CLOSED`);
    await loadTicketsTable();
  } catch (error) {
    showAlert(
      "dashboardAlert",
      "danger",
      `Gagal menutup tiket: ${escapeHtml(error.message)}`
    );
    showToast("danger", "Gagal Menutup Tiket", error.message);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initEntranceAnimations();

  const page = document.body.dataset.page;
  if (page === "reporter") {
    initReporterPage();
  } else if (page === "dashboard") {
    initDashboardPage();
  }
});
