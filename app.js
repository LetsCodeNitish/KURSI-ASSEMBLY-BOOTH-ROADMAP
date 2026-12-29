/* Kursi AC-266 Polling Station Roadmap Dashboard */
(function () {
  "use strict";

  const DATA = window.KURSI_DATA || { meta: {}, stations: [] };
  const META = DATA.meta || {};
  const STATIONS = DATA.stations || [];
  const START = META.startLocation || { lat: 27.1703087, lng: 81.2197851, label: "Start Point" };

  const STORAGE_VISITS = "kursi266_visits_v1";
  const STORAGE_WEBHOOK = "kursi266_sheet_webhook_v1";
  const STORAGE_2022 = "kursi266_data2022_v1";
  const STORAGE_LAST_VISITED = "kursi266_last_visited_v1";
  const STORAGE_DAY_STARTED = "kursi266_day_started_v1";

  let visits = loadJson(STORAGE_VISITS, {}); // { [pcNo]: { status, updatedAt, contacts:[], remarks:[] } }
  let data2022 = loadJson(STORAGE_2022, {}); // { [pcNo]: { totalVoters, winner, margin, bjp, sp, bsp, source } }
  const DEFAULT_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbydbrJbGezAZPsTXIuKxzF4-wMKiISp8xK_SHYGaT1NJFNTu3Th0vSEn5ZA_KTamp389Q/exec";
  let webhookUrl = localStorage.getItem(STORAGE_WEBHOOK) || DEFAULT_WEBHOOK_URL;
  let lastVisitedToday = loadJson(STORAGE_LAST_VISITED, null); // { date, pcNo, pcName, lat, lng, at }
  let dayStartedDate = localStorage.getItem(STORAGE_DAY_STARTED) || "";

  function isDayStartedToday() {
    return dayStartedDate === todayDateKey();
  }
  function updateStartVisitButton() {
    const btn = document.getElementById("btnNextClosest");
    if (!btn) return;
    btn.innerHTML = isDayStartedToday() ? "&#x279C; Next Visit" : "&#x25B6; Start Visiting";
  }

  function todayDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getActiveLastVisited() {
    if (!lastVisitedToday) return null;
    if (lastVisitedToday.date !== todayDateKey()) {
      // Midnight 12:00 AM reset: clear ONLY today's origin (visited GREEN stations stay GREEN!)
      lastVisitedToday = null;
      localStorage.removeItem(STORAGE_LAST_VISITED);
      return null;
    }
    return lastVisitedToday;
  }

  let gpsPos = null; // { lat, lng, accuracy }
  let gpsWatchId = null;
  let selectedPcNo = null;
  let activeTab = "overview";

  // Leaflet map state
  let map = null;
  let markers = {};
  let startMarker = null;
  let gpsMarker = null;
  let routeLine = null;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveVisits() {
    localStorage.setItem(STORAGE_VISITS, JSON.stringify(visits));
  }
  function getVisit(pcNo) {
    if (!visits[pcNo]) {
      visits[pcNo] = { status: "not_visited", updatedAt: null, contacts: [], remarks: [] };
    }
    return visits[pcNo];
  }
  function getStatus(pcNo) {
    return (visits[pcNo] && visits[pcNo].status) || "not_visited";
  }
  function getOrigin() {
    if (gpsPos) return { lat: gpsPos.lat, lng: gpsPos.lng, label: "Live GPS" };
    const lv = getActiveLastVisited();
    if (lv) return { lat: lv.lat, lng: lv.lng, label: `Last Visited: PS #${lv.pcNo}` };
    return { lat: START.lat, lng: START.lng, label: "Candidate House" };
  }
  function buildGoogleMapsDirectionsUrl(st) {
    const o = getOrigin();
    if (st.coordSource === "block_centroid_approx") {
      return st.googleSearchUrl;
    }
    return `https://www.google.com/maps/dir/?api=1&origin=${o.lat},${o.lng}&destination=${st.lat},${st.lng}&travelmode=driving`;
  }
  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function distFromOrigin(st) {
    const o = getOrigin();
    return haversineKm(o.lat, o.lng, st.lat, st.lng);
  }
  function statusColor(status) {
    if (status === "visited") return "#16a34a";
    if (status === "visiting") return "#eab308";
    return "#dc2626";
  }
  function statusLabel(status) {
    if (status === "visited") return "Visited";
    if (status === "visiting") return "Visiting";
    return "Not Visited";
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // -------------------- MAP INIT --------------------
  function initMap() {
    if (typeof L === "undefined") {
      document.getElementById("map").innerHTML =
        '<div style="padding:24px;color:#14283c;font-weight:700;">Map tiles require internet. All stations &amp; Google Maps buttons still work in the list!</div>';
      return;
    }
    map = L.map("map", { zoomControl: true }).setView([START.lat, START.lng], 12);
    const streetLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    });
    const satelliteLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, attribution: "&copy; Esri World Imagery" }
    );
    const satLabelsOverlay = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, attribution: "&copy; Esri Labels" }
    );
    const satHybridLayer = L.layerGroup([satelliteLayer, satLabelsOverlay]);
    const terrainLayer = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxZoom: 17,
      attribution: "&copy; OpenTopoMap (CC-BY-SA)",
    });

    streetLayer.addTo(map);
    L.control.layers(
      {
        "Street Map": streetLayer,
        "Satellite + Labels": satHybridLayer,
        "Landscape / Terrain": terrainLayer,
      },
      null,
      { position: "topleft", collapsed: true }
    ).addTo(map);

    // Draw exact 266 - Kursi Assembly boundary polygon (from ElectionTruth map)
    if (Array.isArray(DATA.boundary) && DATA.boundary.length > 3) {
      const poly = L.polygon(DATA.boundary, {
        color: "#14283c",
        weight: 2.5,
        fillColor: "#14283c",
        fillOpacity: 0.04,
      }).addTo(map);
      map.fitBounds(poly.getBounds(), { padding: [18, 18] });
    }

    // Fixed daily start location marker
    startMarker = L.circleMarker([START.lat, START.lng], {
      radius: 10,
      color: "#d9731a",
      weight: 3,
      fillColor: "#14283c",
      fillOpacity: 1,
    })
      .addTo(map)
      .bindPopup(
        `<strong>&#x2B50; Daily Start Location</strong><br>Lat: ${START.lat.toFixed(5)}, Lng: ${START.lng.toFixed(5)}<br><a href="${START.resolvedUrl}" target="_blank" rel="noopener">Open in Google Maps</a>`
      );

    // Polling Station markers
    STATIONS.forEach((st) => {
      const m = L.circleMarker([st.lat, st.lng], {
        radius: 7,
        color: "#ffffff",
        weight: 1.5,
        fillColor: statusColor(getStatus(st.pcNo)),
        fillOpacity: 0.92,
      }).addTo(map);

      m.bindTooltip(`<strong>PS #${st.pcNo}</strong> — ${st.pcName}<br/>Booths: ${st.boothNumbers.join(", ")}`, {
        direction: "top",
        offset: [0, -6],
      });
      m.on("click", () => openStation(st.pcNo, false));
      markers[st.pcNo] = m;
    });
  }

  function updateMarkerColors() {
    STATIONS.forEach((st) => {
      const m = markers[st.pcNo];
      if (!m) return;
      const status = getStatus(st.pcNo);
      const isSel = st.pcNo === selectedPcNo;
      m.setStyle({
        fillColor: statusColor(status),
        radius: isSel ? 11 : 7,
        color: isSel ? "#14283c" : "#ffffff",
        weight: isSel ? 3 : 1.5,
      });
      if (isSel) m.bringToFront();
    });
  }

  function drawRouteTo(st) {
    if (!map || !st) return;
    const o = getOrigin();
    if (routeLine) map.removeLayer(routeLine);
    routeLine = L.polyline(
      [
        [o.lat, o.lng],
        [st.lat, st.lng],
      ],
      { color: "#14283c", weight: 3, dashArray: "7 6", opacity: 0.85 }
    ).addTo(map);
  }

  // -------------------- KPIs --------------------
  function updateKpis() {
    let visited = 0, visiting = 0, notVisited = 0;
    STATIONS.forEach((st) => {
      const s = getStatus(st.pcNo);
      if (s === "visited") visited++;
      else if (s === "visiting") visiting++;
      else notVisited++;
    });
    const total = STATIONS.length || 1;
    const pct = Math.round((visited / total) * 100);
    document.getElementById("kpiTotalPcs").textContent = STATIONS.length;
    document.getElementById("kpiTotalBooths").textContent = META.totalBooths || 497;
    document.getElementById("kpiVisited").textContent = visited;
    document.getElementById("kpiVisiting").textContent = visiting;
    document.getElementById("kpiRemaining").textContent = notVisited;
    document.getElementById("kpiPct").textContent = pct + "%";
    document.getElementById("progressBar").style.width = pct + "%";
    const mv = document.getElementById("mVisited");
    if (mv) {
      mv.textContent = visited;
      document.getElementById("mVisiting").textContent = visiting;
      document.getElementById("mRemaining").textContent = notVisited;
    }
    const lv = getActiveLastVisited();
    document.getElementById("originLabel").textContent = gpsPos
      ? `Origin: Live GPS (${gpsPos.lat.toFixed(4)}, ${gpsPos.lng.toFixed(4)})`
      : lv
        ? `Next from: PS #${lv.pcNo} ${lv.pcName} (resets 12 AM)`
        : `Start: Candidate House (${START.lat.toFixed(4)}, ${START.lng.toFixed(4)})`;
  }

  // -------------------- LIST FILTER / SORT --------------------
  function getFilteredStations() {
    const q = document.getElementById("searchInput").value.trim().toLowerCase();
    const blk = document.getElementById("filterBlock").value;
    const sts = document.getElementById("filterStatus").value;
    const tier = document.getElementById("filterTier").value;
    const sortBy = document.getElementById("sortBy").value;

    const list = STATIONS.filter((st) => {
      if (blk !== "ALL" && st.block !== blk) return false;
      if (sts !== "ALL" && getStatus(st.pcNo) !== sts) return false;
      if (tier !== "ALL") {
        const t = st.history2024 ? st.history2024.tier : "Unmatched";
        if (t !== tier) return false;
      }
      if (q && !st.searchText.includes(q)) return false;
      return true;
    });

    if (sortBy === "distance") {
      list.sort((a, b) => distFromOrigin(a) - distFromOrigin(b));
    } else if (sortBy === "deficit") {
      list.sort((a, b) => (a.history2024?.bjpMinusInc ?? 99999) - (b.history2024?.bjpMinusInc ?? 99999));
    } else {
      list.sort((a, b) => a.pcNo - b.pcNo);
    }
    return list;
  }

  function renderList() {
    const list = getFilteredStations();
    const visibleSet = new Set(list.map((s) => s.pcNo));
    // Highlight/show only matching stations on the map when searching Block/Panchayat!
    if (map) {
      STATIONS.forEach((st) => {
        const m = markers[st.pcNo];
        if (!m) return;
        const match = visibleSet.has(st.pcNo);
        m.setStyle({
          fillOpacity: match ? 0.94 : 0.14,
          opacity: match ? 1 : 0.18,
        });
      });
    }
    document.getElementById("listCount").textContent = `Showing ${list.length} of ${STATIONS.length} polling stations`;
    const container = document.getElementById("stationList");
    container.innerHTML = list
      .map((st) => {
        const s = getStatus(st.pcNo);
        const d = distFromOrigin(st).toFixed(1);
        const h24 = st.history2024;
        const marginText = h24 ? `${h24.bjpMinusInc >= 0 ? "+" : ""}${h24.bjpMinusInc}` : "N/A";
        const tierPill = h24
          ? `<span class="pill ${h24.tier === "Battleground" ? "pill-saffron" : h24.bjpMinusInc >= 0 ? "pill-green" : "pill-red"}">${esc(h24.tier)} (${marginText})</span>`
          : "";
        const vRec = visits[st.pcNo];
        const noteCount = (vRec?.contacts?.length || 0) + (vRec?.remarks?.length || 0);
        return `
          <div class="st-card status-${s} ${st.pcNo === selectedPcNo ? "selected" : ""}" data-pc="${st.pcNo}">
            <div class="st-top">
              <span class="st-id"><span class="ps-badge-sm">PS #${st.pcNo}</span> ${esc(st.block)}</span>
              <span class="st-dist">${d} km</span>
            </div>
            <div class="st-name">${esc(st.pcName)} ${st.lgdGp ? `<span style="font-weight:500;color:#5a6b7c;">(${esc(st.lgdGp)})</span>` : ""}</div>
            <div class="st-meta"><strong>Booth${st.boothCount > 1 ? "s" : ""}:</strong> ${st.boothNumbers.join(", ")} &bull; ${esc(st.gpMapped)}</div>
            <div class="st-badges">
              <span class="pill pill-${s === "visited" ? "green" : s === "visiting" ? "yellow" : "red"}">${statusLabel(s)}</span>
              ${tierPill}
              ${noteCount > 0 ? `<span class="pill pill-navy">${noteCount} saved notes</span>` : ""}
            </div>
          </div>`;
      })
      .join("");

    container.querySelectorAll(".st-card").forEach((el) => {
      el.addEventListener("click", () => openStation(Number(el.dataset.pc), true));
    });
  }

  // -------------------- STATION DRAWER --------------------
  function openStation(pcNo, switchToMap = false) {
    const st = STATIONS.find((x) => x.pcNo === pcNo);
    if (!st) return;
    selectedPcNo = pcNo;

    document.getElementById("dPsBadge").textContent = `PS #${st.pcNo}`;
    document.getElementById("dBoothsBadge").textContent = `Booth${st.boothCount > 1 ? "s" : ""}: ${st.boothNumbers.join(", ")}`;
    document.getElementById("dBlockBadge").textContent = `${st.block} • ${st.areaType}`;
    document.getElementById("dTitle").textContent = `${st.pcName}${st.lgdGp ? " (" + st.lgdGp + ")" : ""}`;
    document.getElementById("dSub").textContent = st.address || `${st.gpMapped}${st.lgdVillages ? " • " + st.lgdVillages : ""}`;
    document.getElementById("btnGoogleMaps").href = buildGoogleMapsDirectionsUrl(st);

    document.getElementById("drawerBackdrop").hidden = false;
    const dr = document.getElementById("stationDrawer");
    dr.classList.add("open");
    dr.setAttribute("aria-hidden", "false");

    renderDrawerTab();
    updateMarkerColors();
    renderList();
    drawRouteTo(st);
    if (map) {
      map.setView([st.lat, st.lng], Math.max(map.getZoom(), 13), { animate: true });
    }
    if (switchToMap && window.innerWidth <= 900) {
      document.getElementById("workspace").dataset.mobileView = "map";
      document.querySelectorAll(".mtab").forEach((b) => b.classList.toggle("active", b.dataset.view === "map"));
    }
  }

  function closeDrawer() {
    document.getElementById("drawerBackdrop").hidden = true;
    const dr = document.getElementById("stationDrawer");
    dr.classList.remove("open");
    dr.setAttribute("aria-hidden", "true");
  }

  function renderDrawerTab() {
    const st = STATIONS.find((x) => x.pcNo === selectedPcNo);
    if (!st) return;
    document.querySelectorAll(".dtab").forEach((b) => b.classList.toggle("active", b.dataset.tab === activeTab));
    const body = document.getElementById("drawerBody");
    const v = getVisit(st.pcNo);
    const d = distFromOrigin(st).toFixed(2);

    if (activeTab === "overview") {
      const ssr = st.ssr2027;
      const ssrHtml = ssr
        ? `<div class="info-box">
             <h4>SSR 2027 Draft Demographics</h4>
             <div class="info-grid">
               <div class="stat-mini"><div class="v">${ssr.electors.toLocaleString()}</div><div class="l">Draft Electors</div></div>
               <div class="stat-mini"><div class="v">${ssr.womenPer1000}</div><div class="l">Women / 1,000 Men</div></div>
               <div class="stat-mini"><div class="v">${ssr.youthPct}%</div><div class="l">Youth Share (18–29)</div></div>
               <div class="stat-mini"><div class="v">${ssr.seniorPct}%</div><div class="l">Senior Share (60+)</div></div>
             </div>
           </div>`
        : "";
      body.innerHTML = `
        <div class="info-box">
          <h4>Polling Station Snapshot</h4>
          <div class="info-grid">
            <div class="stat-mini"><div class="v">${statusLabel(v.status)}</div><div class="l">Visit Status</div></div>
            <div class="stat-mini"><div class="v">${d} km</div><div class="l">Distance from ${gpsPos ? "GPS" : "Start"}</div></div>
            <div class="stat-mini"><div class="v">${st.boothCount}</div><div class="l">Current Booths (2025/26)</div></div>
            <div class="stat-mini"><div class="v">${st.history2024 ? st.history2024.totalPolled.toLocaleString() : "—"}</div><div class="l">2024 Total Polled</div></div>
          </div>
        </div>
        ${ssrHtml}
        <div class="info-box">
          <h4>Booths Inside This Polling Station (${st.boothCount})</h4>
          ${st.booths
            .map(
              (b) => `
            <div class="booth-item">
              <strong>Booth #${b.boothNo}</strong> &mdash; ${esc(b.building)}<br/>
              <span style="color:#5a6b7c;">Areas: ${esc(b.pollingAreas || "—")}</span>
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (activeTab === "history") {
      const h24 = st.history2024;
      const h22 = data2022[st.pcNo] || st.history2022;
      const h22Html = h22
        ? h22.booths
          ? `<div class="info-box">
              <h4>2022 Vidhan Sabha (${h22.boothCount2022} Booth${h22.boothCount2022 > 1 ? "s" : ""}${h22.electors ? ` • ${h22.electors.toLocaleString()} Electors` : ""})</h4>
              <div class="info-grid" style="margin-bottom:8px;">
                <div class="stat-mini" style="border-left:3px solid #16a34a;">
                  <div class="v" style="font-size:13.5px;">${esc(h22.winnerParty || h22.winner || "—")}: ${Number(h22.winnerVotes || 0).toLocaleString()}</div>
                  <div class="l">Winner &bull; ${esc(h22.winnerName || "")}</div>
                </div>
                <div class="stat-mini" style="border-left:3px solid #d9731a;">
                  <div class="v" style="font-size:13.5px;">${esc(h22.runnerUpParty || "—")}: ${Number(h22.runnerUpVotes || 0).toLocaleString()}</div>
                  <div class="l">Runner-Up &bull; ${esc(h22.runnerUpName || "")}</div>
                </div>
              </div>
              <div style="font-size:11.5px;color:#14283c;font-weight:700;margin-bottom:6px;">
                Margin: ${(h22.winnerMargin !== undefined ? `+${Number(h22.winnerMargin).toLocaleString()}` : "—")} &bull; Booth Wins: ${Object.entries(h22.partyWins || {}).map(([p,c]) => `${p}: ${c}`).join(" · ")}
              </div>
              ${h22.bjp !== undefined ? `
                ${barRow("BJP (Sakendra Pratap)", h22.bjp, (h22.bjp + h22.sp + h22.bsp + (h22.aimim || 0) + (h22.inc || 0) + (h22.oth || 0)) || 1, "#d9731a")}
                ${barRow("SP (Rakesh Verma)", h22.sp, (h22.bjp + h22.sp + h22.bsp + (h22.aimim || 0) + (h22.inc || 0) + (h22.oth || 0)) || 1, "#b83227")}
                ${barRow("BSP (Meeta Gautam)", h22.bsp, (h22.bjp + h22.sp + h22.bsp + (h22.aimim || 0) + (h22.inc || 0) + (h22.oth || 0)) || 1, "#2563a6")}
                <div style="font-size:11px;color:#5a6b7c;margin:4px 0 8px 0;">
                  Turnout: <strong>${(h22.turnout || 0).toLocaleString()}</strong> (${h22.turnoutPct || 0}%) &bull; NOTA: ${h22.nota || 0} &bull; AIMIM: ${h22.aimim || 0} &bull; INC: ${h22.inc || 0}
                </div>
              ` : ""}
              ${h22.booths
                .map(
                  (b) => `<div class="booth-item" style="border-left-color:${b.winnerParty === "BJP" ? "#d9731a" : b.winnerParty === "SP" ? "#b83227" : b.winnerParty === "BSP" ? "#2563a6" : "#64748b"};">
                    <strong>2022 PS ${b.boothNo}</strong> &mdash; <span class="pill ${b.winnerParty === "BJP" ? "pill-saffron" : b.winnerParty === "SP" ? "pill-red" : "pill-navy"}">${esc(b.winnerParty)} ${Number(b.winnerVotes || 0).toLocaleString()}</span> <span style="font-size:11px;color:#5a6b7c;">vs</span> <span class="pill">${esc(b.runnerUpParty || "—")} ${Number(b.runnerUpVotes || 0).toLocaleString()}</span> <span style="font-size:11px;font-weight:700;color:#14283c;">(${esc(b.marginLabel)})</span><br/>
                    <span style="color:#5a6b7c;font-size:11.2px;">${esc(b.school)}${b.electors ? ` &bull; ${b.electors} electors` : ""}</span>
                  </div>`
                )
                .join("")}
            </div>`
          : `<div class="info-box">
              <h4>2022 Vidhan Sabha</h4>
              <div class="info-grid">
                <div class="stat-mini"><div class="v">${esc(h22.winner || "—")}</div><div class="l">2022 Winner</div></div>
                <div class="stat-mini"><div class="v">${esc(h22.margin ?? "—")}</div><div class="l">2022 Margin</div></div>
                <div class="stat-mini"><div class="v">${esc(h22.bjp ?? "—")}</div><div class="l">BJP Votes</div></div>
                <div class="stat-mini"><div class="v">${esc(h22.sp ?? "—")}</div><div class="l">SP Votes</div></div>
                <div class="stat-mini"><div class="v">${esc(h22.bsp ?? "—")}</div><div class="l">BSP Votes</div></div>
                <div class="stat-mini"><div class="v">${esc(h22.totalVoters ?? "—")}</div><div class="l">Total Voters / Polled</div></div>
              </div>
            </div>`
        : "";

      const h24Html = h24
        ? `<div class="info-box">
            <h4>2024 Lok Sabha Form-20 (${h24.boothCount2024} Booths: ${h24.booths2024.join(", ")})</h4>
            <div class="info-grid" style="margin-bottom:10px;">
              <div class="stat-mini"><div class="v">${esc(h24.leader)}</div><div class="l">2024 Leader</div></div>
              <div class="stat-mini"><div class="v" style="color:${h24.bjpMinusInc >= 0 ? "#15803d" : "#b91c1c"}">${h24.bjpMinusInc >= 0 ? "+" : ""}${h24.bjpMinusInc}</div><div class="l">BJP − INC Margin</div></div>
            </div>
            ${barRow("BJP", h24.bjp, h24.valid, "#d9731a")}
            ${barRow("INC / INDIA", h24.inc, h24.valid, "#b83227")}
            ${barRow("BSP", h24.bsp, h24.valid, "#2563a6")}
            ${barRow("Others", h24.oth, h24.valid, "#64748b")}
            <div style="font-size:11px;color:#5a6b7c;margin-top:6px;">
              Valid: <strong>${h24.valid.toLocaleString()}</strong> &bull; NOTA: ${h24.nota} &bull; Total Polled: ${h24.totalPolled.toLocaleString()}
              ${st.splitNew2025 ? '<br/><strong style="color:#9a3412;">&#x26A0; Newly split polling centre in 2025/26 roll (more booths than 2024).</strong>' : ""}
            </div>
          </div>`
        : `<div class="info-box"><p>2024 Form-20 match unavailable.</p></div>`;

      body.innerHTML = h22Html + h24Html;
    } else if (activeTab === "strategy") {
      const p = st.pri2021;
      body.innerHTML = `
        <div class="info-box">
          <h4>How to Win This Polling Station</h4>
          <p style="font-weight:600;color:#14283c;">${esc(st.strategy)}</p>
        </div>
        ${
          p
            ? `<div class="info-box">
                <h4>2021 Gram Panchayat Leadership (SEC UP)</h4>
                <div style="font-size:12.2px;display:grid;gap:6px;">
                  <div><strong>Reservation:</strong> ${esc(p.reservation || "—")} &bull; <strong>2021 Poll %:</strong> ${esc(p.gpPollPct2021 || "—")}% &bull; <strong>GP Electors:</strong> ${esc(p.gpElectors2021 || "—")}</div>
                  <div><strong>Pradhan:</strong> ${esc(p.pradhanName || "—")} (${esc(p.pradhanVotes || "—")} votes)
                    ${p.pradhanMobile ? ` &bull; <a class="tel-link" href="tel:${esc(p.pradhanMobile)}">&#x260E; ${esc(p.pradhanMobile)}</a>` : " &bull; <span style='color:#64748b'>Mobile not in SEC</span>"}
                  </div>
                  <div><strong>Runner-Up:</strong> ${esc(p.runnerUpName || "—")} (${esc(p.runnerUpVotes || "—")} votes)
                    ${p.runnerUpMobile ? ` &bull; <a class="tel-link" href="tel:${esc(p.runnerUpMobile)}">&#x260E; ${esc(p.runnerUpMobile)}</a>` : " &bull; <span style='color:#64748b'>Mobile not in SEC</span>"}
                  </div>
                </div>
              </div>`
            : `<div class="info-box"><p style="color:#5a6b7c;">Urban / non-GP polling station — coordinate with Nagar Panchayat Chairman &amp; Ward Parshads.</p></div>`
        }
      `;
    } else if (activeTab === "social") {
      const c = st.casteAggregate;
      body.innerHTML = `
        <div class="warn-note">
          <strong>Privacy Notice:</strong> Aggregate official GP-level reference only (unofficial planning guide). Never tag individual voters by caste or religion.
        </div>
        ${
          c
            ? `<div class="info-box">
                <h4>Official GP 3-Way Aggregate (${esc(st.gpMapped)})</h4>
                ${barRow("OBC", c.obc, c.total, "#d9731a")}
                ${barRow("SC", c.sc, c.total, "#2563a6")}
                ${barRow("General", c.gen, c.total, "#16a34a")}
                <div style="font-size:11px;color:#5a6b7c;margin-top:6px;">Total GP Base: <strong>${c.total.toLocaleString()}</strong></div>
              </div>`
            : `<div class="info-box"><p style="color:#5a6b7c;">Urban / unmapped GP — aggregate 3-way breakdown not found in rural survey.</p></div>`
        }
      `;
    } else if (activeTab === "visit") {
      const boothOptions = [
        `<option value="All Booths">All Booths (${st.boothNumbers.join(", ")})</option>`,
        ...st.booths.map((b) => `<option value="Booth #${b.boothNo}">Booth #${b.boothNo} — ${esc(b.pollingAreas || b.building)}</option>`),
      ].join("");

      const nextSt = findNextClosestFrom(st.pcNo);
      const savedBannerHtml = v._justSaved
        ? `<div class="saved-banner">
             <div class="saved-title">&#x2713; Saved to database</div>
             <div class="saved-sub">${esc(v._savedMsg || "All booth details, contacts & remarks saved.")}</div>
             ${
               nextSt
                 ? `<div class="next-prompt">
                      <div>
                        <span class="next-lbl">Next Closest Polling Station (${distFromOrigin(nextSt).toFixed(1)} km)</span><br/>
                        <strong>PC #${nextSt.pcNo}: ${esc(nextSt.pcName)}</strong> (${nextSt.boothCount} booth${nextSt.boothCount > 1 ? "s" : ""})
                      </div>
                      <button id="btnVisitNextPs" class="btn btn-saffron">Visit Next Polling Station &#x279C;</button>
                    </div>`
                 : `<div class="next-prompt"><strong>&#x1F389; All 298 polling stations have been visited!</strong></div>`
             }
           </div>`
        : "";

      body.innerHTML = `
        ${savedBannerHtml}
        <div class="info-box">
          <h4>Add Responsible Person by Booth (Multiple Allowed)</h4>
          <label class="field-lbl" style="display:block;margin-bottom:4px;">Select Booth in This Polling Station</label>
          <select id="cBooth" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;margin-bottom:6px;background:#fff;">
            ${boothOptions}
          </select>
          <div class="form-row">
            <input id="cName" type="text" placeholder="Responsible Person Name" />
            <input id="cMobile" type="tel" placeholder="Mobile Number" />
          </div>
          <div style="display:flex;gap:6px;margin-bottom:8px;">
            <input id="cRole" type="text" placeholder="Role / Note (e.g. Booth Head, Influencer)" />
            <button id="btnAddContact" class="btn btn-navy" style="flex-shrink:0;">+ Add</button>
          </div>
          <div id="contactsList">
            ${
              v.contacts.length
                ? v.contacts
                    .map(
                      (c, i) => `
                  <div class="contact-item">
                    <div>
                      <span class="pill pill-saffron" style="margin-right:4px;">${esc(c.booth || "All Booths")}</span>
                      <strong>${esc(c.name)}</strong>${c.mobile ? ` &bull; <a class="tel-link" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a>` : ""}<br/>
                      <span style="color:#5a6b7c;">${esc(c.role || "")}</span>
                    </div>
                    <button class="del-btn" data-del-contact="${i}">&#x2715;</button>
                  </div>`
                    )
                    .join("")
                : '<p style="color:#64748b;font-size:12px;">No responsible persons added yet.</p>'
            }
          </div>
        </div>

        <div class="info-box">
          <h4>Add Remarks (Multiple Timestamped Entries)</h4>
          <textarea id="rText" rows="2" placeholder="Enter booth remark, local issue, or follow-up..."></textarea>
          <div style="display:flex;gap:6px;margin:7px 0 9px 0;">
            <button id="btnAddRemark" class="btn btn-navy">+ Add Remark</button>
            <button id="btnSaveVisit" class="btn btn-green-solid">Save</button>
          </div>
          <div id="remarksList">
            ${
              v.remarks.length
                ? v.remarks
                    .map(
                      (r, i) => `
                  <div class="remark-item">
                    <div>${esc(r.text)}<br/><span style="font-size:10.5px;color:#64748b;">${esc(r.ts)}</span></div>
                    <button class="del-btn" data-del-remark="${i}">&#x2715;</button>
                  </div>`
                    )
                    .join("")
                : '<p style="color:#64748b;font-size:12px;">No remarks recorded yet.</p>'
            }
          </div>
        </div>
      `;

      const visitNextBtn = document.getElementById("btnVisitNextPs");
      if (visitNextBtn && nextSt) {
        visitNextBtn.addEventListener("click", () => {
          v._justSaved = false;
          activeTab = "overview";
          openStation(nextSt.pcNo, true);
        });
      }

      document.getElementById("btnAddContact").addEventListener("click", () => {
        const booth = document.getElementById("cBooth").value;
        const name = document.getElementById("cName").value.trim();
        const mobile = document.getElementById("cMobile").value.trim();
        const role = document.getElementById("cRole").value.trim();
        if (!name) return toast("Please enter the responsible person's name");
        v.contacts.push({ booth, name, mobile, role, ts: new Date().toLocaleString() });
        v.updatedAt = new Date().toISOString();
        v._justSaved = false;
        saveVisits();
        renderDrawerTab();
        renderList();
        toast(`Added ${name} (${booth})`);
      });
      document.getElementById("btnAddRemark").addEventListener("click", () => {
        const text = document.getElementById("rText").value.trim();
        if (!text) return toast("Please type a remark first");
        v.remarks.unshift({ text, ts: new Date().toLocaleString() });
        v.updatedAt = new Date().toISOString();
        v._justSaved = false;
        saveVisits();
        renderDrawerTab();
        renderList();
        toast("Remark added");
      });
      document.getElementById("btnSaveVisit").addEventListener("click", () => {
        // Auto-capture any unsaved contact/remark typed in the boxes before saving
        const nameEl = document.getElementById("cName");
        const mobileEl = document.getElementById("cMobile");
        const roleEl = document.getElementById("cRole");
        const boothEl = document.getElementById("cBooth");
        if (nameEl && nameEl.value.trim()) {
          v.contacts.push({
            booth: boothEl ? boothEl.value : "All Booths",
            name: nameEl.value.trim(),
            mobile: mobileEl ? mobileEl.value.trim() : "",
            role: roleEl ? roleEl.value.trim() : "",
            ts: new Date().toLocaleString(),
          });
        }
        const rEl = document.getElementById("rText");
        if (rEl && rEl.value.trim()) {
          v.remarks.unshift({ text: rEl.value.trim(), ts: new Date().toLocaleString() });
        }
        v.updatedAt = new Date().toISOString();
        v._justSaved = true;
        v._savedMsg = webhookUrl
          ? `Saved at ${new Date().toLocaleTimeString()} • Synced to Google Sheet`
          : `Saved to local database at ${new Date().toLocaleTimeString()}`;
        saveVisits();
        updateKpis();
        updateMarkerColors();
        renderList();
        updateFloatingNext();
        renderDrawerTab();
        body.scrollTop = 0;
        toast("Saved to database");
        if (webhookUrl) pushStationToSheet(st, true);
      });
      body.querySelectorAll("[data-del-contact]").forEach((btn) =>
        btn.addEventListener("click", () => {
          v.contacts.splice(Number(btn.dataset.delContact), 1);
          saveVisits();
          renderDrawerTab();
          renderList();
        })
      );
      body.querySelectorAll("[data-del-remark]").forEach((btn) =>
        btn.addEventListener("click", () => {
          v.remarks.splice(Number(btn.dataset.delRemark), 1);
          saveVisits();
          renderDrawerTab();
          renderList();
        })
      );
    }
  }

  function barRow(label, val, total, color) {
    const pct = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
    return `
      <div class="bar-row">
        <div class="bar-head"><span>${esc(label)}</span><span>${val.toLocaleString()} (${pct}%)</span></div>
        <div class="bar-bg"><div class="bar-fill" style="width:${Math.min(pct, 100)}%;background:${color};"></div></div>
      </div>`;
  }

  // -------------------- STATUS CHANGES --------------------
  function setStatus(pcNo, newStatus, openVisitTab = false) {
    const v = getVisit(pcNo);
    const prevStatus = v.status || "not_visited";
    const st = STATIONS.find((x) => x.pcNo === pcNo);

    // STRICT GREEN LOCK: Once a polling station is Visited (Green), it stays Green
    // unless the user explicitly clicks "Mark Not Visited" and confirms.
    if (prevStatus === "visited" && newStatus === "visiting") {
      toast(`PS #${pcNo} is already Visited (Green). Use "Mark Not Visited" to undo.`);
      return;
    }
    if (prevStatus === "visited" && newStatus === "not_visited") {
      const ok = window.confirm(
        `PS #${pcNo}${st ? " (" + st.pcName + ")" : ""} is marked Visited (Green).\n\nAre you sure you want to change it back to Not Visited (Red)?`
      );
      if (!ok) return;
      if (lastVisitedToday && lastVisitedToday.pcNo === pcNo) {
        lastVisitedToday = null;
        localStorage.removeItem(STORAGE_LAST_VISITED);
      }
    }

    v.status = newStatus;
    v.updatedAt = new Date().toISOString();

    // Update today's last-visited routing origin (resets automatically at 12:00 AM)
    if (newStatus === "visited" && st) {
      lastVisitedToday = {
        date: todayDateKey(),
        pcNo: st.pcNo,
        pcName: st.pcName,
        lat: st.lat,
        lng: st.lng,
        at: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_LAST_VISITED, JSON.stringify(lastVisitedToday));
    }

    saveVisits();
    updateKpis();
    updateMarkerColors();
    renderList();
    updateFloatingNext();
    if (openVisitTab) activeTab = "visit";
    renderDrawerTab();
    toast(`PS #${pcNo} marked ${statusLabel(newStatus)}`);
    if (webhookUrl && st) {
      pushStationToSheet(st, true);
    }
  }

  // Any NON-GREEN station (not_visited or visiting) can be picked when starting/continuing
  function findNextClosest() {
    const notGreen = STATIONS.filter((st) => getStatus(st.pcNo) !== "visited");
    if (!notGreen.length) return null;
    notGreen.sort((a, b) => distFromOrigin(a) - distFromOrigin(b));
    return notGreen[0];
  }

  function findNextClosestFrom(excludePcNo) {
    const notGreen = STATIONS.filter((st) => st.pcNo !== excludePcNo && getStatus(st.pcNo) !== "visited");
    if (!notGreen.length) return null;
    notGreen.sort((a, b) => distFromOrigin(a) - distFromOrigin(b));
    return notGreen[0];
  }

  function updateFloatingNext() {
    const box = document.getElementById("floatingNext");
    const next = findNextClosest();
    if (!next || typeof next === "string") {
      box.hidden = true;
      return;
    }
    const d = distFromOrigin(next).toFixed(1);
    box.hidden = false;
    box.innerHTML = `<strong>&#x279C; Next Closest (${d} km)</strong><br/>PC #${next.pcNo}: ${esc(next.pcName)} (${next.boothCount} booths)`;
    box.onclick = () => openStation(next.pcNo, true);
  }

  // -------------------- GPS --------------------
  function toggleGps() {
    const btn = document.getElementById("btnLocateMe");
    if (!navigator.geolocation) return toast("Geolocation not supported in this browser");
    if (gpsWatchId !== null) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
      gpsPos = null;
      btn.classList.remove("btn-active-gps");
      btn.textContent = "📍 Live GPS";
      if (gpsMarker && map) map.removeLayer(gpsMarker);
      gpsMarker = null;
      updateKpis();
      renderList();
      updateFloatingNext();
      toast("Switched back to fixed daily start location");
      return;
    }
    btn.classList.add("btn-active-gps");
    btn.textContent = "GPS Active…";
    gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        gpsPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (map) {
          if (!gpsMarker) {
            gpsMarker = L.circleMarker([gpsPos.lat, gpsPos.lng], {
              radius: 9, color: "#fff", weight: 2.5, fillColor: "#2563eb", fillOpacity: 1,
            }).addTo(map).bindTooltip("Your Live GPS Location");
          } else {
            gpsMarker.setLatLng([gpsPos.lat, gpsPos.lng]);
          }
        }
        updateKpis();
        renderList();
        updateFloatingNext();
        if (selectedPcNo) {
          const st = STATIONS.find((x) => x.pcNo === selectedPcNo);
          if (st) drawRouteTo(st);
        }
      },
      () => toast("Allow location permission to track live GPS"),
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  }

  // -------------------- GOOGLE SHEET SYNC & CSV --------------------
  function buildSyncPayload(st) {
    const v = getVisit(st.pcNo);
    return {
      pcNo: st.pcNo,
      pcName: st.pcName,
      block: st.block,
      gpMapped: st.gpMapped,
      address: st.address || st.pcName,
      boothNumbers: st.boothNumbers.join(", "),
      boothCount: st.boothCount,
      status: v.status,
      updatedAt: v.updatedAt || new Date().toISOString(),
      contacts: v.contacts,
      remarks: v.remarks,
      lat: st.lat,
      lng: st.lng,
    };
  }

  async function pushStationToSheet(st, silent = false) {
    if (!webhookUrl) {
      if (!silent) {
        document.getElementById("syncModal").hidden = false;
        document.getElementById("syncStatusMsg").textContent = "Paste your Google Apps Script URL first to sync live.";
      }
      return;
    }
    try {
      await fetch(webhookUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsert", rows: [buildSyncPayload(st)] }),
      });
      if (!silent) toast(`Synced PC #${st.pcNo} to Google Sheet`);
    } catch {
      if (!silent) toast("Sync failed — check internet / Apps Script URL");
    }
  }

  async function pushAllToSheet() {
    const msg = document.getElementById("syncStatusMsg");
    if (!webhookUrl) {
      msg.textContent = "Please save a valid Google Apps Script Web App URL first.";
      return;
    }
    const touched = STATIONS.filter((st) => {
      const v = visits[st.pcNo];
      return v && (v.status !== "not_visited" || v.contacts.length || v.remarks.length);
    });
    if (!touched.length) {
      msg.textContent = "No visited booths, contacts, or remarks to sync yet.";
      return;
    }
    msg.textContent = `Syncing ${touched.length} polling stations…`;
    try {
      await fetch(webhookUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsert", rows: touched.map(buildSyncPayload) }),
      });
      msg.textContent = `Sent ${touched.length} records to Google Sheet!`;
    } catch {
      msg.textContent = "Error sending to Google Sheet. Check URL & deployment permissions.";
    }
  }

  function exportCsv() {
    const header = [
      "Block",
      "Gram Panchayat",
      "Address of Polling Station",
      "Booth Number",
      "Responsible Person Details",
      "Phone Number",
      "Remarks",
      "PS No",
      "Status",
      "Updated At",
      "Lat",
      "Lng",
    ];
    const lines = [header.join(",")];
    STATIONS.forEach((st) => {
      const v = getVisit(st.pcNo);
      const personDetails = v.contacts
        .map((c) => `[${c.booth || "All Booths"}] ${c.name}${c.role ? " - " + c.role : ""}`.trim())
        .join(" | ");
      const phones = v.contacts.map((c) => c.mobile || "").filter(Boolean).join(" | ");
      const remarks = v.remarks.map((r) => `[${r.ts}] ${r.text}`).join(" | ");
      const row = [
        st.block,
        st.gpMapped,
        st.address || st.pcName,
        st.boothNumbers.join(", "),
        personDetails,
        phones,
        remarks,
        st.pcNo,
        v.status,
        v.updatedAt || "",
        st.lat,
        st.lng,
      ].map((val) => `"${String(val).replace(/"/g, '""')}"`);
      lines.push(row.join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kursi_266_visits_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    toast("Downloaded Google Sheet CSV");
  }

  // -------------------- 2022 CSV / JSON IMPORTER --------------------
  function handleImport2022(file) {
    const msg = document.getElementById("importStatusMsg");
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        let imported = 0;
        if (file.name.toLowerCase().endsWith(".json")) {
          const arr = JSON.parse(text);
          const list = Array.isArray(arr) ? arr : arr.booths || [];
          list.forEach((r) => {
            const pc = Number(r.pc_no || r.pcNo);
            if (!pc) return;
            data2022[pc] = {
              totalVoters: r.total_voters ?? r.totalVoters ?? "",
              winner: r.winner ?? "",
              margin: r.margin ?? "",
              bjp: r.bjp ?? "",
              sp: r.sp ?? "",
              bsp: r.bsp ?? "",
            };
            imported++;
          });
        } else {
          const lines = text.split(/\r?\n/).filter((l) => l.trim());
          const hdr = lines[0].split(",").map((h) => h.trim().toLowerCase());
          const idx = (k) => hdr.findIndex((h) => h.includes(k));
          const iPc = idx("pc");
          const iWin = idx("winner");
          const iMar = idx("margin");
          const iBjp = idx("bjp");
          const iSp = idx("sp");
          const iBsp = idx("bsp");
          const iTot = idx("total");
          lines.slice(1).forEach((ln) => {
            const cols = ln.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
            const pc = iPc >= 0 ? Number(cols[iPc]) : 0;
            if (!pc) return;
            data2022[pc] = {
              winner: iWin >= 0 ? cols[iWin] : "",
              margin: iMar >= 0 ? cols[iMar] : "",
              bjp: iBjp >= 0 ? cols[iBjp] : "",
              sp: iSp >= 0 ? cols[iSp] : "",
              bsp: iBsp >= 0 ? cols[iBsp] : "",
              totalVoters: iTot >= 0 ? cols[iTot] : "",
            };
            imported++;
          });
        }
        localStorage.setItem(STORAGE_2022, JSON.stringify(data2022));
        msg.textContent = `Imported ${imported} polling station 2022 records!`;
        if (selectedPcNo) renderDrawerTab();
        toast(`Imported ${imported} 2022 records`);
      } catch (e) {
        msg.textContent = "Could not parse file. Ensure valid CSV or JSON format.";
      }
    };
    reader.readAsText(file);
  }

  // -------------------- BINDINGS --------------------
  function bindEvents() {
    ["searchInput", "filterBlock", "filterStatus", "filterTier", "sortBy"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderList);
      document.getElementById(id).addEventListener("change", renderList);
    });
    document.getElementById("btnNextClosest").addEventListener("click", () => {
      const firstClickToday = !isDayStartedToday();
      const next = findNextClosest();
      if (!next || !next.pcNo) return toast("All 298 polling stations are Visited (Green)!");
      if (firstClickToday) {
        dayStartedDate = todayDateKey();
        localStorage.setItem(STORAGE_DAY_STARTED, dayStartedDate);
        updateStartVisitButton();
        setStatus(next.pcNo, "visiting", false);
      }
      openStation(next.pcNo, true, "overview");
      toast(firstClickToday ? `Started day! Heading to PS #${next.pcNo}` : `Next non-Green station: PS #${next.pcNo}`);
    });
    document.getElementById("btnLocateMe").addEventListener("click", toggleGps);
    document.getElementById("btnCloseDrawer").addEventListener("click", closeDrawer);
    document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);

    document.getElementById("btnMarkVisiting").addEventListener("click", () => {
      if (selectedPcNo) setStatus(selectedPcNo, "visiting", false);
    });
    document.getElementById("btnMarkVisited").addEventListener("click", () => {
      if (selectedPcNo) setStatus(selectedPcNo, "visited", true);
    });
    document.getElementById("btnMarkNotVisited").addEventListener("click", () => {
      if (selectedPcNo) setStatus(selectedPcNo, "not_visited", false);
    });

    document.querySelectorAll(".dtab").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.tab;
        renderDrawerTab();
      });
    });

    document.querySelectorAll(".mtab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById("workspace").dataset.mobileView = btn.dataset.view;
        document.querySelectorAll(".mtab").forEach((b) => b.classList.toggle("active", b === btn));
        if (btn.dataset.view === "map" && map) setTimeout(() => map.invalidateSize(), 150);
      });
    });

    // Modals & Hamburger Menu
    const sideMenu = document.getElementById("sideMenu");
    const menuBackdrop = document.getElementById("menuBackdrop");
    const closeMenu = () => {
      sideMenu.classList.remove("open");
      sideMenu.setAttribute("aria-hidden", "true");
      menuBackdrop.hidden = true;
    };
    const openMenu = () => {
      sideMenu.classList.add("open");
      sideMenu.setAttribute("aria-hidden", "false");
      menuBackdrop.hidden = false;
    };
    document.getElementById("btnMenu").addEventListener("click", openMenu);
    document.getElementById("btnCloseMenu").addEventListener("click", closeMenu);
    menuBackdrop.addEventListener("click", closeMenu);
    document.getElementById("mGoMap").addEventListener("click", () => {
      document.getElementById("workspace").dataset.mobileView = "map";
      document.querySelectorAll(".mtab").forEach((b) => b.classList.toggle("active", b.dataset.view === "map"));
      if (map) setTimeout(() => map.invalidateSize(), 150);
      closeMenu();
    });
    document.getElementById("mGoList").addEventListener("click", () => {
      document.getElementById("workspace").dataset.mobileView = "list";
      document.querySelectorAll(".mtab").forEach((b) => b.classList.toggle("active", b.dataset.view === "list"));
      closeMenu();
    });
    document.getElementById("mNextClosest").addEventListener("click", () => {
      closeMenu();
      const next = findNextClosest();
      if (next && next.pcNo) openStation(next.pcNo, true);
    });
    document.getElementById("mToggleGps").addEventListener("click", () => {
      closeMenu();
      toggleGps();
    });
    document.getElementById("mOpenSync").addEventListener("click", () => {
      closeMenu();
      document.getElementById("sheetWebhookUrl").value = webhookUrl;
      document.getElementById("syncModal").hidden = false;
    });
    document.getElementById("mExportCsv").addEventListener("click", () => {
      closeMenu();
      exportCsv();
    });
    document.getElementById("mImport2022").addEventListener("click", () => {
      closeMenu();
      document.getElementById("importModal").hidden = false;
    });
    document.getElementById("mResetFilters").addEventListener("click", () => {
      document.getElementById("searchInput").value = "";
      document.getElementById("filterBlock").value = "ALL";
      document.getElementById("filterStatus").value = "ALL";
      document.getElementById("filterTier").value = "ALL";
      document.getElementById("sortBy").value = "distance";
      renderList();
      closeMenu();
      toast("Filters reset");
    });
    document.getElementById("mResetAllRed").addEventListener("click", async () => {
      const ok = window.confirm("Reset ALL 298 polling stations back to Not Visited (Red), clear saved contacts/remarks, and clear Google Sheet rows?");
      if (!ok) return;
      visits = {};
      lastVisitedToday = null;
      localStorage.removeItem(STORAGE_VISITS);
      localStorage.removeItem(STORAGE_LAST_VISITED);
      updateKpis();
      updateMarkerColors();
      renderList();
      updateFloatingNext();
      closeDrawer();
      closeMenu();
      if (webhookUrl) {
        try {
          await fetch(webhookUrl, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "clear" }),
          });
        } catch {}
      }
      toast("All 298 polling stations reset to Red (Not Visited)");
    });

    document.getElementById("btnSyncModal").addEventListener("click", () => {
      document.getElementById("sheetWebhookUrl").value = webhookUrl;
      document.getElementById("syncModal").hidden = false;
    });
    document.querySelectorAll("[data-close]").forEach((b) => {
      b.addEventListener("click", () => { document.getElementById(b.dataset.close).hidden = true; });
    });
    document.getElementById("btnSaveWebhook").addEventListener("click", () => {
      webhookUrl = document.getElementById("sheetWebhookUrl").value.trim();
      localStorage.setItem(STORAGE_WEBHOOK, webhookUrl);
      document.getElementById("syncStatusMsg").textContent = webhookUrl ? "Webhook URL saved!" : "Cleared webhook URL.";
    });
    document.getElementById("btnPushAllSheet").addEventListener("click", pushAllToSheet);
    document.getElementById("btnExportCsv").addEventListener("click", exportCsv);
    document.getElementById("fileImport2022").addEventListener("change", (e) => handleImport2022(e.target.files[0]));
    document.getElementById("btnClear2022").addEventListener("click", () => {
      data2022 = {};
      localStorage.removeItem(STORAGE_2022);
      document.getElementById("importStatusMsg").textContent = "Cleared imported 2022 data.";
      if (selectedPcNo) renderDrawerTab();
    });
  }

  // -------------------- BOOT --------------------
  initMap();
  bindEvents();
  updateStartVisitButton();
  updateKpis();
  renderList();
  updateFloatingNext();

  // Auto-reset daily routing origin & Start Visiting button back to Candidate House at 12:00 AM
  // (ALL Green Visited stations stay Green permanently!)
  let bootDateKey = todayDateKey();
  setInterval(() => {
    const nowKey = todayDateKey();
    if (nowKey !== bootDateKey) {
      bootDateKey = nowKey;
      lastVisitedToday = null;
      dayStartedDate = "";
      localStorage.removeItem(STORAGE_LAST_VISITED);
      localStorage.removeItem(STORAGE_DAY_STARTED);
      updateStartVisitButton();
      updateKpis();
      renderList();
      updateFloatingNext();
      if (selectedPcNo) {
        const st = STATIONS.find((x) => x.pcNo === selectedPcNo);
        if (st) {
          document.getElementById("btnGoogleMaps").href = buildGoogleMapsDirectionsUrl(st);
          drawRouteTo(st);
        }
      }
      toast("12:00 AM reset: start location reset to Candidate House");
    }
  }, 60000);
})();
