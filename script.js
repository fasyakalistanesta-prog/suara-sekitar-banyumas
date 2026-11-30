
document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  // =====================================
  // KONFIGURASI
  // =====================================

  const STORAGE_KEY = "suaraSekitarData";
  const BANYUMAS_CENTER = [-7.424, 109.235];

  const STATUS_LIST = [
    "Laporan Masuk",
    "Diverifikasi",
    "Diteruskan ke OPD",
    "Dalam Penanganan",
    "Menunggu Tindak Lanjut",
    "Selesai",
    "Tidak Dapat Ditindaklanjuti"
  ];

  const AGENCIES = {
    "Jalan Rusak": "Dinas Pekerjaan Umum (DPU)",
    "Sampah": "Dinas Lingkungan Hidup (DLH)",
    "Drainase": "Dinas Pekerjaan Umum (DPU)",
    "Lampu Jalan": "Dinas Perhubungan (Dishub)",
    "Pohon Berbahaya": "DLH / Instansi Teknis Terkait",
    "Fasilitas Umum": "OPD sesuai kewenangan",
    "Ketertiban Umum": "Satuan Polisi Pamong Praja (Satpol PP)",
    "Lainnya": "Admin Pengaduan untuk verifikasi"
  };

  const $ = id => document.getElementById(id);

  let reports = loadData();
  let currentRole = "Masyarakat";
  let currentSection = "dashboard";
  let selectedCoordinates = null;

  let reportMap = null;
  let publicMap = null;
  let adminMap = null;
  let reportMarker = null;
  let publicMarkers = [];
  let adminMarkers = [];

  // =====================================
  // DATA DAN FUNGSI UMUM
  // =====================================

  function loadData() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error(error);
      return [];
    }
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
      return true;
    } catch (error) {
      console.error(error);
      toast("Penyimpanan gagal. Ukuran data mungkin terlalu besar.");
      return false;
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function formatDate(value) {
    return new Date(value).toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  function ticketNumber() {
    const year = new Date().getFullYear();
    const number = Math.floor(100000 + Math.random() * 900000);
    return `SS-${year}-${number}`;
  }

  function findReport(ticket) {
    const value = String(ticket || "").trim().toLowerCase();
    return reports.find(report =>
      String(report.ticket).toLowerCase() === value
    );
  }

  function toast(message) {
    const element = $("toast");
    if (!element) return;

    element.textContent = message;
    element.classList.add("show");

    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      element.classList.remove("show");
    }, 3000);
  }

  function activeCount() {
    return reports.filter(report =>
      !["Selesai", "Tidak Dapat Ditindaklanjuti"].includes(report.status)
    ).length;
  }

  function statusClass(status) {
    if (status === "Selesai") return "status-selesai";
    if (status === "Tidak Dapat Ditindaklanjuti") return "status-ditolak";
    if (status === "Laporan Masuk") return "";
    return "status-proses";
  }

  function statusBadge(status) {
    return `<span class="status-pill ${statusClass(status)}">${escapeHTML(status)}</span>`;
  }

  // =====================================
  // NAVIGASI PER SECTION
  // =====================================

  const pageTitles = {
    dashboard: "Dashboard",
    "buat-laporan": "Buat Pengaduan",
    "pantau-laporan": "Pantau Laporan",
    "laporan-publik": "Laporan Publik",
    "peta-laporan": "Peta Pengaduan",
    riwayat: "Riwayat Saya",
    "admin-overview": "Dashboard Pemerintah",
    "admin-masuk": "Pengaduan Masuk",
    "admin-monitoring": "Monitoring",
    "admin-statistik": "Statistik Laporan",
    "mitra-opd": "Dinas dan Instansi Terkait"
  };

  function navigate(sectionId) {
    const section = $(sectionId);
    if (!section) return;

    if (sectionId.startsWith("admin-") && currentRole !== "Pemerintah") {
      toast("Ganti tampilan ke Pemerintah terlebih dahulu.");
      return;
    }

    document.querySelectorAll(".page-section").forEach(item => {
      item.classList.remove("active");
    });

    section.classList.add("active");
    currentSection = sectionId;

    document.querySelectorAll(".nav-item[data-section]").forEach(button => {
      button.classList.toggle(
        "active",
        button.dataset.section === sectionId
      );
    });

    $("pageTitle").textContent = pageTitles[sectionId] || "SUARA SEKITAR";

    if (sectionId === "peta-laporan") {
      setTimeout(() => {
        initPublicMap();
        refreshPublicMap();
        publicMap?.invalidateSize();
      }, 150);
    }

    if (sectionId === "admin-overview") {
      setTimeout(() => {
        initAdminMap();
        refreshAdminMap();
        adminMap?.invalidateSize();
      }, 150);
    }

    if (sectionId === "buat-laporan" && reportMap) {
      setTimeout(() => reportMap.invalidateSize(), 150);
    }

    $("sidebar").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.querySelectorAll(".nav-item[data-section]").forEach(button => {
    button.addEventListener("click", () => {
      navigate(button.dataset.section);
    });
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
      navigate(button.dataset.go);
    });
  });

  // =====================================
  // GANTI TAMPILAN MASYARAKAT / PEMERINTAH
  // =====================================

  function updateRoleDisplay() {
    const isAdmin = currentRole === "Pemerintah";

    $("roleLabel").textContent = currentRole;
    $("profileRole").textContent = currentRole;
    $("profileName").textContent = isAdmin ? "Admin Pengelola" : "Pengunjung";

    document.querySelectorAll(".admin-only").forEach(item => {
      item.classList.toggle("hidden", !isAdmin);
    });

    $("roleSwitch").innerHTML = isAdmin
      ? "<span>⇄</span> Tampilan Masyarakat"
      : "<span>⇄</span> Tampilan Pemerintah";
  }

  $("roleSwitch").addEventListener("click", () => {
    currentRole = currentRole === "Masyarakat" ? "Pemerintah" : "Masyarakat";
    updateRoleDisplay();

    if (currentRole === "Pemerintah") {
      navigate("admin-overview");
    } else {
      navigate("dashboard");
    }

    toast(`Tampilan ${currentRole} dibuka.`);
  });

  $("mobileMenu").addEventListener("click", () => {
    $("sidebar").classList.toggle("open");
  });

  // =====================================
  // IDENTITAS PELAPOR
  // =====================================

  function updateIdentity() {
    const selected = document.querySelector(
      'input[name="identity"]:checked'
    );

    const anonymous = selected?.value === "anonymous";

    $("identityFields").classList.toggle("hidden", anonymous);
    $("reporterName").required = !anonymous;
  }

  document.querySelectorAll('input[name="identity"]').forEach(input => {
    input.addEventListener("change", updateIdentity);
  });

  updateIdentity();

  // =====================================
  // KATEGORI DAN OPD
  // =====================================

  $("category").addEventListener("change", () => {
    const category = $("category").value;

    $("agencyPreview").textContent = category
      ? AGENCIES[category]
      : "Pilih kategori untuk melihat instansi terkait.";
  });

  // =====================================
  // PETA FORMULIR
  // =====================================

  function initReportMap() {
    if (reportMap || !window.L) return;

    reportMap = L.map("reportMap").setView(BANYUMAS_CENTER, 11);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(reportMap);

    reportMap.on("click", event => {
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));

      selectedCoordinates = { lat, lng };

      if (reportMarker) {
        reportMarker.setLatLng([lat, lng]);
      } else {
        reportMarker = L.marker([lat, lng]).addTo(reportMap);
      }

      reportMarker.bindPopup("Lokasi laporan dipilih").openPopup();

      $("coordinateInfo").textContent =
        `Koordinat: ${lat}, ${lng}`;
    });
  }

  document.querySelectorAll(".location-tab").forEach(button => {
    button.addEventListener("click", () => {
      const mapMode = button.dataset.mode === "map";

      document.querySelectorAll(".location-tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
      });

      $("manualLocation").classList.toggle("hidden", mapMode);
      $("mapLocation").classList.toggle("hidden", !mapMode);

      if (mapMode) {
        initReportMap();
        setTimeout(() => reportMap?.invalidateSize(), 150);
      }
    });
  });

  // =====================================
  // FOTO BUKTI
  // =====================================

  $("photo").addEventListener("change", () => {
    const file = $("photo").files[0];
    $("photoPreview").innerHTML = "";

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast("File harus berupa gambar.");
      $("photo").value = "";
      return;
    }

    if (file.size > 1.5 * 1024 * 1024) {
      toast("Ukuran foto maksimal 1,5 MB.");
      $("photo").value = "";
      return;
    }

    const image = document.createElement("img");
    image.src = URL.createObjectURL(file);
    image.alt = "Preview foto bukti";
    $("photoPreview").appendChild(image);
  });

  function readPhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve("");

      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Gagal membaca foto."));
      reader.readAsDataURL(file);
    });
  }

  // =====================================
  // KIRIM PENGADUAN
  // =====================================

  $("reportForm").addEventListener("submit", async event => {
    event.preventDefault();

    const identity = document.querySelector(
      'input[name="identity"]:checked'
    ).value;

    const isMapMode = document.querySelector(
      ".location-tab.active"
    ).dataset.mode === "map";

    const title = $("title").value.trim();
    const category = $("category").value;
    const description = $("description").value.trim();
    const location = isMapMode
      ? selectedCoordinates
        ? `Koordinat ${selectedCoordinates.lat}, ${selectedCoordinates.lng}`
        : ""
      : $("location").value.trim();

    if (!title || !category || !description || !location) {
      $("formMessage").textContent =
        "Lengkapi judul, kategori, deskripsi, dan lokasi laporan.";
      $("formMessage").style.color = "#c0392b";
      return;
    }

    if (identity === "identified" && !$("reporterName").value.trim()) {
      $("formMessage").textContent = "Nama pelapor wajib diisi.";
      $("formMessage").style.color = "#c0392b";
      return;
    }

    const submitButton = $("reportForm").querySelector(
      'button[type="submit"]'
    );

    submitButton.disabled = true;
    submitButton.textContent = "Mengirim laporan...";

    try {
      const photo = await readPhoto($("photo").files[0]);

      const report = {
        ticket: ticketNumber(),
        title,
        category,
        description,
        location,
        district: $("district").value.trim(),
        locationDetail: $("locationDetail").value.trim(),
        agency: AGENCIES[category] || "Admin Pengaduan",
        identity,
        reporterName: identity === "anonymous"
          ? "Anonim"
          : $("reporterName").value.trim(),
        reporterContact: identity === "anonymous"
          ? ""
          : $("reporterContact").value.trim(),
        photo,
        coordinates: isMapMode ? selectedCoordinates : null,
        status: "Laporan Masuk",
        note: "Laporan diterima dan menunggu verifikasi.",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        history: [{
          status: "Laporan Masuk",
          note: "Laporan berhasil dikirim oleh masyarakat.",
          date: new Date().toISOString()
        }]
      };

      reports.unshift(report);

      if (!saveData()) {
        reports.shift();
        return;
      }

      $("reportForm").reset();
      $("photoPreview").innerHTML = "";
      $("formMessage").textContent = "";
      selectedCoordinates = null;
      reportMarker = null;

      updateIdentity();
      $("category").dispatchEvent(new Event("change"));

      const manualTab = document.querySelector(
        '.location-tab[data-mode="manual"]'
      );
      manualTab.click();

      $("coordinateInfo").textContent = "Belum ada titik lokasi dipilih.";

      refreshAll();

      $("ticketInput").value = report.ticket;
      $("trackingResult").innerHTML = "";

      toast(`Laporan berhasil dikirim. Tiket: ${report.ticket}`);

      alert(
        `Laporan berhasil dikirim!\nNomor tiket: ${report.ticket}\nSimpan nomor tiket untuk melacak laporan.`
      );

      navigate("pantau-laporan");
    } catch (error) {
      console.error(error);
      toast("Terjadi kesalahan ketika mengirim laporan.");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Kirim Pengaduan";
    }
  });

  // =====================================
  // STATISTIK DAN GRAFIK
  // =====================================

  function updateStatistics() {
    const pending = reports.filter(report =>
      ["Laporan Masuk", "Diverifikasi"].includes(report.status)
    ).length;

    const process = reports.filter(report =>
      ["Diteruskan ke OPD", "Dalam Penanganan",
       "Menunggu Tindak Lanjut"].includes(report.status)
    ).length;

    const completed = reports.filter(report =>
      report.status === "Selesai"
    ).length;

    $("totalReports").textContent = reports.length;
    $("pendingReports").textContent = pending;
    $("processReports").textContent = process;
    $("completedReports").textContent = completed;

    $("adminTotal").textContent = reports.length;
    $("adminNew").textContent = reports.filter(
      report => report.status === "Laporan Masuk"
    ).length;
    $("adminProcess").textContent = process;
    $("adminDone").textContent = completed;
  }

  function renderBars(containerId, data, colorClass = "") {
    const container = $(containerId);
    if (!container) return;

    const entries = Object.entries(data);
    const max = Math.max(1, ...entries.map(item => item[1]));

    if (!entries.length || entries.every(item => item[1] === 0)) {
      container.innerHTML = '<div class="empty-state">Belum ada data.</div>';
      return;
    }

    container.innerHTML = entries.map(([label, count]) => `
      <div class="category-line">
        <span>${escapeHTML(label)}</span>
        <div class="bar-track">
          <div class="bar-fill ${colorClass}"
            style="width:${Math.max(2, count / max * 100)}%"></div>
        </div>
        <strong>${count}</strong>
      </div>
    `).join("");
  }

  function renderStatusChart(containerId) {
    const data = {};
    STATUS_LIST.forEach(status => {
      data[status] = reports.filter(report => report.status === status).length;
    });
    renderBars(containerId, data);
  }

  function renderCategoryChart(containerId) {
    const data = {};
    Object.keys(AGENCIES).forEach(category => {
      const count = reports.filter(report =>
        report.category === category
      ).length;
      if (count > 0) data[category] = count;
    });
    renderBars(containerId, data);
  }

  function renderAgencyChart() {
    const data = {};
    reports.forEach(report => {
      data[report.agency] = (data[report.agency] || 0) + 1;
    });
    renderBars("agencyChart", data);
  }

  // =====================================
  // LAPORAN TERBARU
  // =====================================

  function renderRecentReports() {
    const rows = reports.slice(0, 6);

    $("recentReports").innerHTML = rows.length
      ? rows.map(report => `
        <tr>
          <td>${escapeHTML(report.ticket)}</td>
          <td>${escapeHTML(report.title)}</td>
          <td>${escapeHTML(report.category)}</td>
          <td>${formatDate(report.createdAt)}</td>
          <td>${statusBadge(report.status)}</td>
        </tr>
      `).join("")
      : '<tr><td colspan="5" class="empty-cell">Belum ada laporan.</td></tr>';
  }

  // =====================================
  // LAPORAN PUBLIK
  // =====================================

  function renderPublicReports() {
    const category = $("categoryFilter").value;
    const query = $("publicSearch").value.toLowerCase().trim();

    const filtered = reports.filter(report => {
      const matchesCategory = !category || report.category === category;
      const searchable = [
        report.title, report.ticket, report.location,
        report.category, report.district
      ].join(" ").toLowerCase();

      return matchesCategory && searchable.includes(query);
    });

    $("reportList").innerHTML = filtered.length
      ? filtered.map(report => `
        <article class="report-card">
          <span class="report-tag">${escapeHTML(report.category)}</span>
          ${statusBadge(report.status)}
          <h3>${escapeHTML(report.title)}</h3>
          <p>${escapeHTML(report.description)}</p>
          ${report.photo ? `<img src="${report.photo}" alt="Foto laporan">` : ""}
          <p>📍 ${escapeHTML(report.location)}</p>
          <p>🏘️ ${escapeHTML(report.district || "Kecamatan tidak dicantumkan")}</p>
          <p>🏢 ${escapeHTML(report.agency)}</p>
          <p>🎫 ${escapeHTML(report.ticket)}</p>
          <p>📅 ${formatDate(report.createdAt)}</p>
          <p>Pelapor: ${report.identity === "anonymous" ? "Anonim" : "Pelapor terdaftar"}</p>
        </article>
      `).join("")
      : '<div class="empty-state">Belum ada laporan yang sesuai.</div>';
  }

  $("categoryFilter").addEventListener("change", renderPublicReports);
  $("publicSearch").addEventListener("input", renderPublicReports);

  // =====================================
  // PELACAKAN DAN RIWAYAT
  // =====================================

  function renderTracking(report, targetId) {
    const target = $(targetId);

    if (!report) {
      target.innerHTML = '<div class="empty-state">Nomor tiket tidak ditemukan. Periksa kembali nomor tiket kamu.</div>';
      return;
    }

    target.innerHTML = `
      <div class="tracking-result-card">
        <span class="report-tag">${escapeHTML(report.category)}</span>
        ${statusBadge(report.status)}
        <h3>${escapeHTML(report.title)}</h3>
        <p><strong>Nomor tiket:</strong> ${escapeHTML(report.ticket)}</p>
        <p><strong>Lokasi:</strong> ${escapeHTML(report.location)}</p>
        <p><strong>Instansi tujuan:</strong> ${escapeHTML(report.agency)}</p>
        <p><strong>Status:</strong> ${escapeHTML(report.status)}</p>
        <p><strong>Catatan terbaru:</strong> ${escapeHTML(report.note || "-")}</p>
        <h4 style="font-size:12px;margin-top:18px;">Riwayat Perkembangan</h4>
        <div class="status-timeline">
          ${(report.history || []).slice().reverse().map(item => `
            <div class="timeline-item">
              <strong>${escapeHTML(item.status)}</strong>
              <small>${formatDate(item.date)}</small>
              <small>${escapeHTML(item.note || "")}</small>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  $("trackingForm").addEventListener("submit", event => {
    event.preventDefault();
    renderTracking(findReport($("ticketInput").value), "trackingResult");
  });

  $("citizenSearchBtn").addEventListener("click", () => {
    renderTracking(findReport($("citizenTicket").value), "citizenHistory");
  });

  // =====================================
  // PETA PUBLIK DAN PEMERINTAH
  // =====================================

  function makeMap(elementId) {
    if (!window.L || !$(elementId)) return null;

    const map = L.map(elementId).setView(BANYUMAS_CENTER, 10);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(map);

    return map;
  }

  function addReportMarkers(map, markerList) {
    markerList.forEach(marker => marker.remove());
    markerList.length = 0;

    reports.forEach(report => {
      if (!report.coordinates) return;

      const lat = Number(report.coordinates.lat);
      const lng = Number(report.coordinates.lng);

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const marker = L.marker([lat, lng]).addTo(map);

      const popup = `
        <strong>${escapeHTML(report.title)}</strong><br>
        ${escapeHTML(report.category)}<br>
        ${escapeHTML(report.status)}<br>
        Tiket: ${escapeHTML(report.ticket)}
      `;

      marker.bindPopup(popup);
      markerList.push(marker);
    });
  }

  function initPublicMap() {
    if (!publicMap) publicMap = makeMap("publicMap");
  }

  function refreshPublicMap() {
    if (!publicMap) return;
    addReportMarkers(publicMap, publicMarkers);

    $("mapReportCount").textContent =
      `${publicMarkers.length} laporan bertitik lokasi`;
  }

  function initAdminMap() {
    if (!adminMap) adminMap = makeMap("adminMap");
  }

  function refreshAdminMap() {
    if (!adminMap) return;
    addReportMarkers(adminMap, adminMarkers);
  }

  // =====================================
  // ADMIN: DAFTAR DAN FILTER
  // =====================================

  function renderAdminReports() {
    const filter = $("adminFilter").value;
    const query = $("adminSearch").value.toLowerCase().trim();

    const filtered = reports.filter(report => {
      const matchesStatus = !filter || report.status === filter;
      const searchable = [
        report.ticket, report.title, report.location,
        report.category, report.agency
      ].join(" ").toLowerCase();

      return matchesStatus && searchable.includes(query);
    });

    $("adminReportList").innerHTML = filtered.length
      ? filtered.map(report => `
        <article class="admin-report-card" data-ticket="${escapeHTML(report.ticket)}">
          <span class="report-tag">${escapeHTML(report.category)}</span>
          ${statusBadge(report.status)}
          <h3>${escapeHTML(report.title)}</h3>
          <p><strong>Tiket:</strong> ${escapeHTML(report.ticket)}</p>
          <p><strong>Pelapor:</strong> ${escapeHTML(report.reporterName)}</p>
          <p><strong>Kontak:</strong> ${escapeHTML(report.reporterContact || "Tidak dicantumkan")}</p>
          <p><strong>Lokasi:</strong> ${escapeHTML(report.location)}</p>
          <p><strong>Kecamatan:</strong> ${escapeHTML(report.district || "-")}</p>
          <p><strong>Deskripsi:</strong> ${escapeHTML(report.description)}</p>
          <p><strong>Instansi tujuan:</strong> ${escapeHTML(report.agency)}</p>
          ${report.photo ? `<img src="${report.photo}" alt="Bukti laporan">` : ""}
          <label>Perbarui status</label>
          <select class="admin-status">
            ${STATUS_LIST.map(status => `
              <option value="${escapeHTML(status)}" ${status === report.status ? "selected" : ""}>
                ${escapeHTML(status)}
              </option>
            `).join("")}
          </select>
          <label>Catatan tindak lanjut</label>
          <textarea class="admin-note" placeholder="Tuliskan perkembangan penanganan...">${escapeHTML(report.note || "")}</textarea>
          <button type="button" class="btn btn-primary admin-save">Simpan Perubahan</button>
        </article>
      `).join("")
      : '<div class="empty-state">Tidak ada laporan yang sesuai.</div>';
  }

  $("adminFilter").addEventListener("change", renderAdminReports);
  $("adminSearch").addEventListener("input", renderAdminReports);

  $("adminReportList").addEventListener("click", event => {
    const button = event.target.closest(".admin-save");
    if (!button) return;

    if (currentRole !== "Pemerintah") {
      toast("Akses pengelolaan hanya untuk tampilan pemerintah.");
      return;
    }

    const card = button.closest(".admin-report-card");
    const report = findReport(card.dataset.ticket);

    if (!report) return;

    const newStatus = card.querySelector(".admin-status").value;
    const newNote = card.querySelector(".admin-note").value.trim();

    if (newStatus === report.status && newNote === (report.note || "")) {
      toast("Belum ada perubahan.");
      return;
    }

    report.status = newStatus;
    report.note = newNote;
    report.updatedAt = new Date().toISOString();

    report.history = report.history || [];
    report.history.push({
      status: newStatus,
      note: newNote || "Status laporan diperbarui.",
      date: new Date().toISOString()
    });

    if (!saveData()) return;

    refreshAll();
    toast("Status dan catatan laporan berhasil diperbarui.");
  });

  // =====================================
  // MONITORING
  // =====================================

  function renderMonitoring() {
    $("monitoringTable").innerHTML = reports.length
      ? reports.map(report => `
        <tr>
          <td>${escapeHTML(report.ticket)}</td>
          <td>${escapeHTML(report.title)}</td>
          <td>${escapeHTML(report.agency)}</td>
          <td>${statusBadge(report.status)}</td>
          <td>${formatDate(report.updatedAt || report.createdAt)}</td>
        </tr>
      `).join("")
      : '<tr><td colspan="5" class="empty-cell">Belum ada laporan.</td></tr>';
  }

  // =====================================
  // EKSPOR DATA CSV
  // =====================================

  $("exportCsv").addEventListener("click", () => {
    if (currentRole !== "Pemerintah") {
      toast("Fitur ini hanya untuk tampilan pemerintah.");
      return;
    }

    if (!reports.length) {
      toast("Belum ada data untuk diunduh.");
      return;
    }

    const columns = [
      "Nomor Tiket", "Judul", "Kategori", "Deskripsi",
      "Lokasi", "Kecamatan", "Instansi", "Status",
      "Tanggal", "Catatan"
    ];

    const rows = reports.map(report => [
      report.ticket, report.title, report.category,
      report.description, report.location, report.district,
      report.agency, report.status, report.createdAt, report.note
    ]);

    const csvCell = value =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [columns, ...rows]
      .map(row => row.map(csvCell).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "laporan-suara-sekitar.csv";
    link.click();
    URL.revokeObjectURL(url);
  });

  // =====================================
  // PENCARIAN GLOBAL
  // =====================================

  $("globalSearch").addEventListener("keydown", event => {
    if (event.key !== "Enter") return;

    const query = $("globalSearch").value.trim();
    if (!query) return;

    const report = findReport(query);

    if (report) {
      $("ticketInput").value = report.ticket;
      renderTracking(report, "trackingResult");
      navigate("pantau-laporan");
    } else {
      $("publicSearch").value = query;
      renderPublicReports();
      navigate("laporan-publik");
    }
  });

  // =====================================
  // REFRESH SELURUH TAMPILAN
  // =====================================

  function refreshAll() {
    updateStatistics();
    renderStatusChart("statusChart");
    renderCategoryChart("categoryChart");
    renderCategoryChart("adminCategoryChart");
    renderStatusChart("adminStatusChart");
    renderAgencyChart();
    renderRecentReports();
    renderPublicReports();
    renderAdminReports();
    renderMonitoring();

    if (publicMap) refreshPublicMap();
    if (adminMap) refreshAdminMap();
  }

  updateRoleDisplay();
  refreshAll();
  navigate("dashboard");

});
