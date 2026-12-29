import React, { useState, useMemo, useEffect, useRef } from "react";
import kursiData from "./data/polling_stations.json";
import MapPanel from "./components/MapPanel.jsx";
import StationDrawer from "./components/StationDrawer.jsx";
import LoginScreen from "./components/LoginScreen.jsx";
import AdminPanel from "./components/AdminPanel.jsx";
import {
  SHEET_VIEW_URL,
  todayDateKey,
  haversineKm,
  buildSyncPayload,
  exportVisitsCsv,
} from "./utils.js";
import { tr, statusLabelTr } from "./i18n.js";

const STATIONS = kursiData.stations || [];
const META = kursiData.meta || {};
const START = META.startLocation || { lat: 27.1703087, lng: 81.2197851, resolvedUrl: "#" };

const STORAGE_VISITS = "kursi266_visits_v1";
const STORAGE_WEBHOOK = "kursi266_sheet_webhook_v1";
const STORAGE_2022 = "kursi266_data2022_v1";
const STORAGE_LAST_VISITED = "kursi266_last_visited_v1";
const STORAGE_DAY_STARTED = "kursi266_day_started_v1";
const STORAGE_USERS = "kursi266_users_v1";
const STORAGE_SESSION = "kursi266_session_v1";

const DEFAULT_ADMIN = {
  username: "9340705787",
  name: "Nitish",
  password: "nitish",
  role: "admin",
  createdAt: "2026-12-29T00:00:00.000Z",
};

const DEFAULT_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbydbrJbGezAZPsTXIuKxzF4-wMKiISp8xK_SHYGaT1NJFNTu3Th0vSEn5ZA_KTamp389Q/exec";

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [visits, setVisits] = useState(() => loadJson(STORAGE_VISITS, {}));
  const [data2022, setData2022] = useState(() => loadJson(STORAGE_2022, {}));
  const [webhookUrl, setWebhookUrl] = useState(() => localStorage.getItem(STORAGE_WEBHOOK) || DEFAULT_WEBHOOK_URL);
  const [webhookDraft, setWebhookDraft] = useState(() => localStorage.getItem(STORAGE_WEBHOOK) || DEFAULT_WEBHOOK_URL);
  const [lastVisitedToday, setLastVisitedToday] = useState(() => {
    const lv = loadJson(STORAGE_LAST_VISITED, null);
    if (lv && lv.date !== todayDateKey()) {
      localStorage.removeItem(STORAGE_LAST_VISITED);
      return null;
    }
    return lv;
  });
  const [dayStartedDate, setDayStartedDate] = useState(() => localStorage.getItem(STORAGE_DAY_STARTED) || "");
  const isDayStartedToday = dayStartedDate === todayDateKey();

  const [users, setUsers] = useState(() => {
    const saved = loadJson(STORAGE_USERS, []);
    if (!saved.some((u) => String(u.username) === DEFAULT_ADMIN.username)) {
      return [DEFAULT_ADMIN, ...saved];
    }
    return saved;
  });
  const [currentUser, setCurrentUser] = useState(() => loadJson(STORAGE_SESSION, null));
  const [panelMode, setPanelMode] = useState(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_USERS, JSON.stringify(users));
  }, [users]);

  // Pull shared users & visits from Google Sheet Web App when available
  useEffect(() => {
    if (!webhookUrl) return;
    fetch(webhookUrl)
      .then((r) => r.json())
      .then((data) => {
        if (!data || !data.ok) return;
        if (Array.isArray(data.users) && data.users.length) {
          setUsers((prev) => {
            const byId = new Map(prev.map((u) => [String(u.username), u]));
            data.users.forEach((u) => byId.set(String(u.username), u));
            byId.set(DEFAULT_ADMIN.username, DEFAULT_ADMIN);
            return Array.from(byId.values());
          });
        }
        if (Array.isArray(data.visits) && data.visits.length) {
          setVisits((prev) => {
            const next = { ...prev };
            data.visits.forEach((row) => {
              const pcNo = Number(row[7]);
              const st = String(row[8] || "not_visited");
              if (!pcNo) return;
              const existing = next[pcNo];
              if (!existing || existing.status !== "visited" || st === "visited") {
                next[pcNo] = {
                  ...(existing || { contacts: [], remarks: [] }),
                  status: st,
                  visitedByName: row[9] || existing?.visitedByName || "",
                  visitedByUsername: row[10] ? String(row[10]) : existing?.visitedByUsername || "",
                  updatedAt: row[11] || existing?.updatedAt || "",
                };
              }
            });
            return next;
          });
        }
      })
      .catch(() => {});
  }, [webhookUrl]);

  const [gpsPos, setGpsPos] = useState(null);
  const gpsWatchRef = useRef(null);

  const [search, setSearch] = useState("");
  const [filterBlock, setFilterBlock] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [filterTier, setFilterTier] = useState("ALL");
  const [sortBy, setSortBy] = useState("distance");

  const [mobileView, setMobileView] = useState("map");
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState("");
  const [importStatusMsg, setImportStatusMsg] = useState("");

  const [lang, setLang] = useState(() => localStorage.getItem("kursi266_lang") || "en");
  const toggleLang = () => {
    const next = lang === "en" ? "hi" : "en";
    setLang(next);
    localStorage.setItem("kursi266_lang", next);
  };
  const [selectedPcNo, setSelectedPcNo] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 2600);
  };

  useEffect(() => {
    localStorage.setItem(STORAGE_VISITS, JSON.stringify(visits));
  }, [visits]);

  // Auto-reset daily routing origin to Candidate House at 12:00 AM (green visited stations stay green!)
  useEffect(() => {
    let curDay = todayDateKey();
    const id = setInterval(() => {
      const nowDay = todayDateKey();
      if (nowDay !== curDay) {
        curDay = nowDay;
        setLastVisitedToday(null);
        setDayStartedDate("");
        localStorage.removeItem(STORAGE_LAST_VISITED);
        localStorage.removeItem(STORAGE_DAY_STARTED);
        showToast("12:00 AM reset: start from Candidate House (Green stations stay Green)");
      }
    }, 60000);
    return () => clearInterval(id);
  }, []);

  const origin = useMemo(() => {
    if (gpsPos) return { lat: gpsPos.lat, lng: gpsPos.lng, label: "Live GPS" };
    if (lastVisitedToday && lastVisitedToday.date === todayDateKey()) {
      return {
        lat: lastVisitedToday.lat,
        lng: lastVisitedToday.lng,
        label: `PS #${lastVisitedToday.pcNo}`,
      };
    }
    return { lat: START.lat, lng: START.lng, label: "Candidate House" };
  }, [gpsPos, lastVisitedToday]);

  const counts = useMemo(() => {
    let visitedByMe = 0, visitedByOther = 0, visiting = 0, notVisited = 0;
    STATIONS.forEach((st) => {
      const v = visits[st.pcNo];
      const s = v?.status || "not_visited";
      if (s === "visited") {
        if (currentUser && v?.visitedByUsername && String(v.visitedByUsername) !== String(currentUser.username)) {
          visitedByOther++;
        } else {
          visitedByMe++;
        }
      } else if (s === "visiting") {
        visiting++;
      } else {
        notVisited++;
      }
    });
    const totalVisited = visitedByMe + visitedByOther;
    return {
      visited: totalVisited,
      visitedByMe,
      visitedByOther,
      visiting,
      notVisited,
      pct: Math.round((totalVisited / (STATIONS.length || 1)) * 100),
    };
  }, [visits, currentUser]);

  const nextClosest = useMemo(() => {
    const redOnly = STATIONS.filter((st) => (visits[st.pcNo]?.status || "not_visited") === "not_visited");
    if (!redOnly.length) return null;
    redOnly.sort(
      (a, b) =>
        haversineKm(origin.lat, origin.lng, a.lat, a.lng) -
        haversineKm(origin.lat, origin.lng, b.lat, b.lng)
    );
    return redOnly[0];
  }, [visits, origin.lat, origin.lng]);

  const filteredStations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = STATIONS.filter((st) => {
      const status = visits[st.pcNo]?.status || "not_visited";
      if (filterBlock !== "ALL" && st.block !== filterBlock) return false;
      if (filterStatus !== "ALL" && status !== filterStatus) return false;
      if (filterTier !== "ALL" && (st.history2024?.tier || "Unmatched") !== filterTier) return false;
      if (q && !st.searchText.includes(q)) return false;
      return true;
    });
    if (sortBy === "distance") {
      list.sort(
        (a, b) =>
          haversineKm(origin.lat, origin.lng, a.lat, a.lng) -
          haversineKm(origin.lat, origin.lng, b.lat, b.lng)
      );
    } else if (sortBy === "deficit") {
      list.sort((a, b) => (a.history2024?.bjpMinusInc ?? 99999) - (b.history2024?.bjpMinusInc ?? 99999));
    } else {
      list.sort((a, b) => a.pcNo - b.pcNo);
    }
    return list;
  }, [search, filterBlock, filterStatus, filterTier, sortBy, visits, origin.lat, origin.lng]);

  const pushRowsToSheet = async (rows, silent = false) => {
    if (!webhookUrl) return;
    try {
      await fetch(webhookUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsert", rows }),
      });
      if (!silent) showToast(`Synced ${rows.length} row(s) to Google Sheet`);
    } catch {
      if (!silent) showToast("Sync failed — check Apps Script URL");
    }
  };

  const openStation = (pcNo, switchToMap = false, tab = "overview") => {
    setSelectedPcNo(pcNo);
    setActiveTab(tab);
    if (switchToMap && window.innerWidth <= 900) setMobileView("map");
  };

  const handleSetStatus = (pcNo, newStatus, openVisitTab = false) => {
    const st = STATIONS.find((x) => x.pcNo === pcNo);
    const prev = visits[pcNo]?.status || "not_visited";

    // STRICT GREEN LOCK: never downgrade Visited (Green) automatically
    if (prev === "visited" && newStatus === "visiting") {
      showToast(`PS #${pcNo} is already Visited (Green). Use "Mark Not Visited" to undo.`);
      return;
    }
    if (prev === "visited" && newStatus === "not_visited") {
      const ok = window.confirm(
        `PS #${pcNo}${st ? " (" + st.pcName + ")" : ""} is marked Visited (Green).\n\nAre you sure you want to change it back to Not Visited (Red)?`
      );
      if (!ok) return;
      if (lastVisitedToday?.pcNo === pcNo) {
        setLastVisitedToday(null);
        localStorage.removeItem(STORAGE_LAST_VISITED);
      }
    }

    const updatedRec = {
      ...(visits[pcNo] || { contacts: [], remarks: [] }),
      status: newStatus,
      visitedByName: newStatus === "visited" ? (currentUser?.name || "") : (visits[pcNo]?.visitedByName || ""),
      visitedByUsername: newStatus === "visited" ? (currentUser?.username || "") : (visits[pcNo]?.visitedByUsername || ""),
      updatedAt: new Date().toISOString(),
    };
    setVisits((prevMap) => ({ ...prevMap, [pcNo]: updatedRec }));

    if (newStatus === "visited" && st) {
      const lv = {
        date: todayDateKey(),
        pcNo: st.pcNo,
        pcName: st.pcName,
        lat: st.lat,
        lng: st.lng,
        at: new Date().toISOString(),
      };
      setLastVisitedToday(lv);
      localStorage.setItem(STORAGE_LAST_VISITED, JSON.stringify(lv));
    }

    if (openVisitTab) setActiveTab("visit");
    showToast(`PS #${pcNo} — ${statusLabelTr(lang, newStatus)}`);
    if (webhookUrl && st) pushRowsToSheet([buildSyncPayload(st, updatedRec)], true);
  };

  const handleAddContact = (pcNo, contact) => {
    setVisits((prev) => {
      const cur = prev[pcNo] || { status: "not_visited", contacts: [], remarks: [] };
      return {
        ...prev,
        [pcNo]: { ...cur, contacts: [...(cur.contacts || []), contact], updatedAt: new Date().toISOString(), _justSaved: false },
      };
    });
    showToast(`Added ${contact.name} (${contact.booth})`);
  };

  const handleDelContact = (pcNo, idx) => {
    setVisits((prev) => {
      const cur = prev[pcNo] || { status: "not_visited", contacts: [], remarks: [] };
      return { ...prev, [pcNo]: { ...cur, contacts: cur.contacts.filter((_, i) => i !== idx) } };
    });
  };

  const handleAddRemark = (pcNo, remark) => {
    setVisits((prev) => {
      const cur = prev[pcNo] || { status: "not_visited", contacts: [], remarks: [] };
      return {
        ...prev,
        [pcNo]: { ...cur, remarks: [remark, ...(cur.remarks || [])], updatedAt: new Date().toISOString(), _justSaved: false },
      };
    });
    showToast("Remark added");
  };

  const handleDelRemark = (pcNo, idx) => {
    setVisits((prev) => {
      const cur = prev[pcNo] || { status: "not_visited", contacts: [], remarks: [] };
      return { ...prev, [pcNo]: { ...cur, remarks: cur.remarks.filter((_, i) => i !== idx) } };
    });
  };

  const handleSaveVisit = (st, pendingContact, pendingRemark) => {
    const cur = visits[st.pcNo] || { status: "not_visited", contacts: [], remarks: [] };
    const nextContacts = pendingContact ? [...(cur.contacts || []), pendingContact] : cur.contacts || [];
    const nextRemarks = pendingRemark ? [pendingRemark, ...(cur.remarks || [])] : cur.remarks || [];
    const updatedRec = {
      ...cur,
      contacts: nextContacts,
      remarks: nextRemarks,
      updatedAt: new Date().toISOString(),
      _justSaved: true,
      _savedMsg: webhookUrl
        ? `Saved at ${new Date().toLocaleTimeString()} • Synced to Google Sheet`
        : `Saved to local database at ${new Date().toLocaleTimeString()}`,
    };
    setVisits((prev) => ({ ...prev, [st.pcNo]: updatedRec }));
    showToast("Saved to database");
    if (webhookUrl) pushRowsToSheet([buildSyncPayload(st, updatedRec)], true);
  };

  const toggleGps = () => {
    if (!navigator.geolocation) return showToast("Geolocation not supported");
    if (gpsWatchRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchRef.current);
      gpsWatchRef.current = null;
      setGpsPos(null);
      showToast("Switched back to last visited / Candidate House");
      return;
    }
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => setGpsPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => showToast("Allow location permission to track live GPS"),
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
  };

  const handleImport2022 = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        const nextMap = { ...data2022 };
        let imported = 0;
        if (file.name.toLowerCase().endsWith(".json")) {
          const arr = JSON.parse(text);
          const list = Array.isArray(arr) ? arr : arr.booths || [];
          list.forEach((r) => {
            const pc = Number(r.pc_no || r.pcNo);
            if (!pc) return;
            nextMap[pc] = {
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
          lines.slice(1).forEach((ln) => {
            const cols = ln.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
            const pc = idx("pc") >= 0 ? Number(cols[idx("pc")]) : 0;
            if (!pc) return;
            nextMap[pc] = {
              winner: idx("winner") >= 0 ? cols[idx("winner")] : "",
              margin: idx("margin") >= 0 ? cols[idx("margin")] : "",
              bjp: idx("bjp") >= 0 ? cols[idx("bjp")] : "",
              sp: idx("sp") >= 0 ? cols[idx("sp")] : "",
              bsp: idx("bsp") >= 0 ? cols[idx("bsp")] : "",
              totalVoters: idx("total") >= 0 ? cols[idx("total")] : "",
            };
            imported++;
          });
        }
        setData2022(nextMap);
        localStorage.setItem(STORAGE_2022, JSON.stringify(nextMap));
        setImportStatusMsg(`Imported ${imported} polling station 2022 records!`);
        showToast(`Imported ${imported} 2022 records`);
      } catch {
        setImportStatusMsg("Invalid CSV/JSON format.");
      }
    };
    reader.readAsText(file);
  };

  const selectedStation = useMemo(
    () => STATIONS.find((s) => s.pcNo === selectedPcNo) || null,
    [selectedPcNo]
  );

  const nextRedExcludingSelected = useMemo(() => {
    const red = STATIONS.filter(
      (st) => st.pcNo !== selectedPcNo && (visits[st.pcNo]?.status || "not_visited") === "not_visited"
    );
    if (!red.length) return null;
    red.sort(
      (a, b) =>
        haversineKm(origin.lat, origin.lng, a.lat, a.lng) -
        haversineKm(origin.lat, origin.lng, b.lat, b.lng)
    );
    return red[0];
  }, [selectedPcNo, visits, origin.lat, origin.lng]);

  const handleCreateUser = async (newUserObj) => {
    setUsers((prev) => [...prev, newUserObj]);
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "upsert_user", user: newUserObj }),
        });
      } catch {}
    }
    showToast(lang === "hi" ? `यूज़र बनाया गया: ${newUserObj.name}` : `Created user: ${newUserObj.name}`);
  };

  if (!currentUser) {
    return (
      <LoginScreen
        users={users}
        lang={lang}
        onToggleLang={(l) => { setLang(l); localStorage.setItem("kursi266_lang", l); }}
        onLogin={(u) => {
          setCurrentUser(u);
          localStorage.setItem(STORAGE_SESSION, JSON.stringify(u));
          showToast(lang === "hi" ? `स्वागत है, ${u.name}!` : `Welcome, ${u.name}!`);
        }}
      />
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <button className="hamburger-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu">&#9776;</button>
          <div className="brand-badge">AC-266</div>
          <div>
            <h1>{tr(lang, "appTitle")}</h1>
            <p className="subtitle">{tr(lang, "appSub")}</p>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="lang-switch" role="group" aria-label="Language switch">
            <button
              type="button"
              className={`lang-opt ${lang === "en" ? "active" : ""}`}
              onClick={() => { setLang("en"); localStorage.setItem("kursi266_lang", "en"); }}
            >
              EN
            </button>
            <button
              type="button"
              className={`lang-opt ${lang === "hi" ? "active" : ""}`}
              onClick={() => { setLang("hi"); localStorage.setItem("kursi266_lang", "hi"); }}
            >
              हिन्दी
            </button>
          </div>
          <button
            className="btn btn-saffron"
            onClick={() => {
              if (!nextClosest) return showToast(tr(lang, "allDone"));
              if (!isDayStartedToday) {
                const today = todayDateKey();
                setDayStartedDate(today);
                localStorage.setItem(STORAGE_DAY_STARTED, today);
                handleSetStatus(nextClosest.pcNo, "visiting", false);
              }
              openStation(nextClosest.pcNo, true, "overview");
            }}
          >
            {isDayStartedToday ? tr(lang, "nextVisit") : tr(lang, "startVisiting")}
          </button>
          <button className={`btn btn-outline ${gpsPos ? "btn-active-gps" : ""}`} onClick={toggleGps}>
            {gpsPos ? tr(lang, "gpsActive") : tr(lang, "liveGps")}
          </button>
          {currentUser.role === "admin" && (
            <>
              <a className="btn btn-outline" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }} href={SHEET_VIEW_URL} target="_blank" rel="noopener">
                &#x1F4CA; {tr(lang, "sheetShort")}
              </a>
              <button className="btn btn-outline" onClick={() => { setWebhookDraft(webhookUrl); setSyncModalOpen(true); }}>
                &#x2601; {tr(lang, "sync")}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Hamburger Menu */}
      {menuOpen && (
        <>
          <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
          <nav className="side-menu open">
            <div className="menu-head">
              <div>
                <div className="menu-kicker">{lang === "hi" ? "AC-266 कुर्सी • बाराबंकी" : "AC-266 Kursi • Barabanki"}</div>
                <h3>{tr(lang, "menuTitle")}</h3>
              </div>
              <button className="icon-btn" onClick={() => setMenuOpen(false)}>&times;</button>
            </div>
            <div className="menu-stats">
              <div><strong>{counts.visited}</strong><span>{tr(lang, "visited")}</span></div>
              <div><strong>{counts.visiting}</strong><span>{tr(lang, "visiting")}</span></div>
              <div><strong>{counts.notVisited}</strong><span>{tr(lang, "leftRed")}</span></div>
            </div>
            <div className="menu-links">
              <button className="menu-item" onClick={() => { setMobileView("map"); setMenuOpen(false); }}>{tr(lang, "mMap")}</button>
              <button className="menu-item" onClick={() => { setMobileView("list"); setMenuOpen(false); }}>{tr(lang, "mList")}</button>
              <button className="menu-item" onClick={() => { setMenuOpen(false); if (nextClosest) openStation(nextClosest.pcNo, true); }}>{tr(lang, "mNext")}</button>
              <button className="menu-item" onClick={() => { setMenuOpen(false); toggleGps(); }}>{tr(lang, "mGps")}</button>
              <button className="menu-item" onClick={() => { setMenuOpen(false); setPanelMode("tracker"); }}>
                &#x1F465; {lang === "hi" ? "टीम विज़िट ट्रैकर" : "Team Visit Tracker"}
              </button>
              {currentUser.role === "admin" && (
                <button className="menu-item" onClick={() => { setMenuOpen(false); setPanelMode("admin"); }}>
                  &#x1F510; {lang === "hi" ? "एडमिन पैनल (यूज़र बनाएं)" : "Admin Panel (Create Users)"}
                </button>
              )}
              <button className="menu-item" onClick={() => { setMenuOpen(false); setCurrentUser(null); localStorage.removeItem(STORAGE_SESSION); }}>
                &#x1F6AA; {lang === "hi" ? `लॉगआउट (${currentUser.name})` : `Logout (${currentUser.name})`}
              </button>
              <hr className="menu-sep" />
              {currentUser.role === "admin" && (
                <>
                  <div className="menu-sec-lbl">{tr(lang, "secSheet")}</div>
                  <a className="menu-item" href={SHEET_VIEW_URL} target="_blank" rel="noopener">{tr(lang, "mSheet")}</a>
                  <button className="menu-item" onClick={() => { setMenuOpen(false); setWebhookDraft(webhookUrl); setSyncModalOpen(true); }}>{tr(lang, "mSyncSetup")}</button>
                  <button className="menu-item" onClick={() => { setMenuOpen(false); exportVisitsCsv(STATIONS, visits); showToast(lang === "hi" ? "CSV डाउनलोड हो गया" : "Downloaded CSV"); }}>{tr(lang, "mExportCsv")}</button>
                  <button className="menu-item" onClick={() => { setMenuOpen(false); setImportModalOpen(true); }}>{tr(lang, "mImport2022")}</button>
                  <hr className="menu-sep" />
                </>
              )}
              <a className="menu-item" href={START.resolvedUrl} target="_blank" rel="noopener">{tr(lang, "mHouse")}</a>
              <button className="menu-item" onClick={() => { setSearch(""); setFilterBlock("ALL"); setFilterStatus("ALL"); setFilterTier("ALL"); setSortBy("distance"); setMenuOpen(false); showToast(lang === "hi" ? "फ़िल्टर रीसेट हो गए" : "Filters reset"); }}>{tr(lang, "mResetFilters")}</button>
              {currentUser.role === "admin" && (
                <button className="menu-item" style={{ color: "#b91c1c" }} onClick={async () => {
                  const ok = window.confirm(lang === "hi"
                    ? "क्या आप सभी 298 मतदान केंद्रों को लाल (शेष) करना और गूगल शीट साफ़ करना चाहते हैं?"
                    : "Reset ALL 298 polling stations back to Not Visited (Red), clear saved contacts/remarks, and clear Google Sheet rows?");
                  if (!ok) return;
                  setVisits({});
                  setLastVisitedToday(null);
                  setSelectedPcNo(null);
                  localStorage.removeItem(STORAGE_VISITS);
                  localStorage.removeItem(STORAGE_LAST_VISITED);
                  setMenuOpen(false);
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
                  showToast(lang === "hi" ? "सभी 298 केंद्र लाल (शेष) कर दिए गए" : "All 298 polling stations reset to Red (Not Visited)");
                }}>{tr(lang, "mResetAllRed")}</button>
              )}
            </div>
            <div className="menu-foot">
              {lang === "hi"
                ? <>कॉलम: <strong>ब्लॉक, ग्राम पंचायत, पता, बूथ संख्या, जिम्मेदार व्यक्ति, फ़ोन, टिप्पणी</strong></>
                : <>Columns: <strong>Block, Gram Panchayat, Address, Booth No., Responsible Person, Phone, Remarks</strong></>}
            </div>
          </nav>
        </>
      )}

      <section className="kpi-strip">
        <div className="kpi-card"><span className="kpi-val">{STATIONS.length}</span><span className="kpi-lbl">{tr(lang, "pollingStations")}</span></div>
        <div className="kpi-card"><span className="kpi-val">{META.totalBooths || 497}</span><span className="kpi-lbl">{tr(lang, "totalBooths")}</span></div>
        <div className="kpi-card kpi-green"><span className="kpi-val">{counts.visited}</span><span className="kpi-lbl">{tr(lang, "visitedGreen")}</span></div>
        <div className="kpi-card kpi-yellow"><span className="kpi-val">{counts.visiting}</span><span className="kpi-lbl">{tr(lang, "visitingYellow")}</span></div>
        <div className="kpi-card kpi-red"><span className="kpi-val">{counts.notVisited}</span><span className="kpi-lbl">{tr(lang, "notVisitedRed")}</span></div>
        <div className="kpi-progress">
          <div className="progress-head"><span>{tr(lang, "fieldCoverage")}</span><strong>{counts.pct}%</strong></div>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${counts.pct}%` }} /></div>
          <div className="origin-line">
            {gpsPos
              ? `${tr(lang, "originGps")} (${gpsPos.lat.toFixed(4)}, ${gpsPos.lng.toFixed(4)})`
              : lastVisitedToday && lastVisitedToday.date === todayDateKey()
                ? `${tr(lang, "nextFrom")}: PS #${lastVisitedToday.pcNo} ${lastVisitedToday.pcName} (${tr(lang, "resets12")})`
                : `${tr(lang, "startHouse")} (${START.lat.toFixed(4)}, ${START.lng.toFixed(4)})`}
          </div>
        </div>
      </section>

      <nav className="mobile-tabs">
        <button className={`mtab ${mobileView === "map" ? "active" : ""}`} onClick={() => setMobileView("map")}>{tr(lang, "mapView")}</button>
        <button className={`mtab ${mobileView === "list" ? "active" : ""}`} onClick={() => setMobileView("list")}>{tr(lang, "stationsList")}</button>
      </nav>

      <main className="workspace" data-mobile-view={mobileView}>
        <aside className="sidebar">
          <div className="filters">
            <input type="search" placeholder={tr(lang, "searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="filter-row">
              <select value={filterBlock} onChange={(e) => setFilterBlock(e.target.value)}>
                <option value="ALL">{tr(lang, "allBlocks")}</option>
                <option value="Nindura">{lang === "hi" ? "निन्दूरा" : "Nindura"}</option>
                <option value="Fatehpur">{lang === "hi" ? "फतेहपुर ग्रामीण" : "Fatehpur Rural"}</option>
                <option value="Suratganj">{lang === "hi" ? "सूरतगंज" : "Suratganj"}</option>
                <option value="Fatehpur NP">{lang === "hi" ? "फतेहपुर नगर पंचायत" : "Fatehpur NP"}</option>
                <option value="Belhara NP">{lang === "hi" ? "बेलहरा नगर पंचायत" : "Belhara NP"}</option>
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                <option value="ALL">{tr(lang, "allStatuses")}</option>
                <option value="not_visited">{tr(lang, "notVisitedRed")}</option>
                <option value="visiting">{tr(lang, "visitingYellow")}</option>
                <option value="visited">{tr(lang, "visitedGreen")}</option>
              </select>
            </div>
            <div className="filter-row">
              <select value={filterTier} onChange={(e) => setFilterTier(e.target.value)}>
                <option value="ALL">{tr(lang, "allTiers")}</option>
                <option value="Battleground">{lang === "hi" ? "कड़ा मुकाबला (Battleground)" : "Battleground (Pivot)"}</option>
                <option value="Deep Deficit">{lang === "hi" ? "बड़ा अंतर (पीछे)" : "Deep Deficit"}</option>
                <option value="Mod Deficit">{lang === "hi" ? "मध्यम अंतर (पीछे)" : "Mod Deficit"}</option>
                <option value="BJP Lead">{lang === "hi" ? "भाजपा बढ़त" : "BJP Lead"}</option>
                <option value="Stronghold">{lang === "hi" ? "मज़बूत गढ़" : "Stronghold"}</option>
              </select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="distance">{tr(lang, "sortDistance")}</option>
                <option value="pc">{tr(lang, "sortPc")}</option>
                <option value="deficit">{tr(lang, "sortDeficit")}</option>
              </select>
            </div>
            <div className="list-count">{tr(lang, "showing")} {filteredStations.length} {tr(lang, "of")} {STATIONS.length} {tr(lang, "pollingStations")}</div>
          </div>

          <div className="station-list">
            {filteredStations.map((st) => {
              const vRec = visits[st.pcNo];
              const s = vRec?.status || "not_visited";
              const isOther =
                s === "visited" &&
                currentUser &&
                vRec?.visitedByUsername &&
                String(vRec.visitedByUsername) !== String(currentUser.username);
              const d = haversineKm(origin.lat, origin.lng, st.lat, st.lng).toFixed(1);
              const h24 = st.history2024;
              const notesCount = (vRec?.contacts?.length || 0) + (vRec?.remarks?.length || 0);
              return (
                <div
                  key={st.pcNo}
                  className={`st-card ${isOther ? "status-visited-other" : `status-${s}`} ${st.pcNo === selectedPcNo ? "selected" : ""}`}
                  onClick={() => openStation(st.pcNo, true)}
                >
                  <div className="st-top">
                    <span className="st-id"><span className="ps-badge-sm">PS #{st.pcNo}</span> {st.block}</span>
                    <span className="st-dist">{d} km</span>
                  </div>
                  <div className="st-name">{st.pcName} {st.lgdGp && <span style={{ fontWeight: 500, color: "#5a6b7c" }}>({st.lgdGp})</span>}</div>
                  <div className="st-meta"><strong>Booth{st.boothCount > 1 ? "s" : ""}:</strong> {st.boothNumbers.join(", ")} &bull; {st.gpMapped}</div>
                  <div className="st-badges">
                    <span className={`pill pill-${isOther ? "orange" : s === "visited" ? "green" : s === "visiting" ? "yellow" : "red"}`}>
                      {isOther ? `${lang === "hi" ? "अन्य" : "Other"}: ${vRec.visitedByName}` : statusLabelTr(lang, s)}
                    </span>
                    {h24 && (
                      <span className={`pill ${h24.tier === "Battleground" ? "pill-saffron" : h24.bjpMinusInc >= 0 ? "pill-green" : "pill-red"}`}>
                        {h24.tier} ({h24.bjpMinusInc >= 0 ? "+" : ""}{h24.bjpMinusInc})
                      </span>
                    )}
                    {notesCount > 0 && <span className="pill pill-navy">{notesCount} {tr(lang, "savedNotes")}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        <MapPanel
          stations={STATIONS}
          boundary={kursiData.boundary || []}
          visits={visits}
          startLocation={START}
          origin={origin}
          gpsPos={gpsPos}
          selectedPcNo={selectedPcNo}
          nextClosest={nextClosest}
          onSelectStation={(pcNo, sw) => openStation(pcNo, sw)}
          visibleMobile={mobileView === "map"}
          lang={lang}
          currentUser={currentUser}
        />
      </main>

      <StationDrawer
        station={selectedStation}
        visit={selectedPcNo ? visits[selectedPcNo] : null}
        origin={origin}
        data2022={data2022}
        nextRedStation={nextRedExcludingSelected}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        webhookUrl={webhookUrl}
        onClose={() => setSelectedPcNo(null)}
        onSetStatus={handleSetStatus}
        onAddContact={handleAddContact}
        onDelContact={handleDelContact}
        onAddRemark={handleAddRemark}
        onDelRemark={handleDelRemark}
        onSaveVisit={handleSaveVisit}
        onVisitNext={(pcNo) => openStation(pcNo, true, "overview")}
        lang={lang}
        currentUser={currentUser}
      />

      {panelMode && (
        <AdminPanel
          mode={panelMode}
          currentUser={currentUser}
          users={users}
          visits={visits}
          stations={STATIONS}
          lang={lang}
          onClose={() => setPanelMode(null)}
          onCreateUser={handleCreateUser}
          onOpenStation={(pcNo) => openStation(pcNo, true, "overview")}
        />
      )}

      {syncModalOpen && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-head">
              <h3>{tr(lang, "syncModalTitle")}</h3>
              <button className="icon-btn" onClick={() => setSyncModalOpen(false)}>&times;</button>
            </div>
            <div className="modal-body">
              <p className="help">
                {lang === "hi"
                  ? "लाइव डेटा लिखने के लिए Google Apps Script Web App URL यहाँ सेव करें।"
                  : <>Paste your deployed <strong>Google Apps Script Web App URL</strong> (from <code>google_sheets_sync.gs</code>) to write rows straight into your Google Sheet.</>}
              </p>
              <a className="btn btn-outline-dark" style={{ textAlign: "center", textDecoration: "none" }} href={SHEET_VIEW_URL} target="_blank" rel="noopener">
                {tr(lang, "mSheet")}
              </a>
              <label className="field-lbl">{lang === "hi" ? "गूगल Apps Script Web App URL" : "Google Apps Script Web App URL"}</label>
              <input type="url" value={webhookDraft} onChange={(e) => setWebhookDraft(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" />
              <div className="modal-actions">
                <button className="btn btn-navy" onClick={() => {
                  const clean = webhookDraft.trim();
                  setWebhookUrl(clean);
                  localStorage.setItem(STORAGE_WEBHOOK, clean);
                  setSyncStatusMsg(clean ? (lang === "hi" ? "URL सेव हो गया!" : "Webhook URL saved!") : (lang === "hi" ? "URL हटाया गया।" : "Cleared webhook URL."));
                }}>{tr(lang, "saveUrl")}</button>
                <button className="btn btn-saffron" onClick={async () => {
                  if (!webhookUrl) return setSyncStatusMsg(lang === "hi" ? "पहले सही URL सेव करें।" : "Save a valid Apps Script URL first.");
                  const touched = STATIONS.filter((st) => {
                    const v = visits[st.pcNo];
                    return v && (v.status !== "not_visited" || v.contacts?.length || v.remarks?.length);
                  });
                  if (!touched.length) return setSyncStatusMsg(lang === "hi" ? "सिंक करने के लिए अभी कोई विज़िट नहीं है।" : "No visited booths to sync yet.");
                  await pushRowsToSheet(touched.map((st) => buildSyncPayload(st, visits[st.pcNo])), false);
                  setSyncStatusMsg(lang === "hi" ? `${touched.length} रिकॉर्ड गूगल शीट में भेज दिए गए!` : `Sent ${touched.length} rows to Google Sheet!`);
                }}>{tr(lang, "syncAllNow")}</button>
                <button className="btn btn-outline-dark" onClick={() => { exportVisitsCsv(STATIONS, visits); showToast(lang === "hi" ? "CSV डाउनलोड हो गया" : "Downloaded CSV"); }}>{tr(lang, "downloadCsv")}</button>
              </div>
              <div className="status-msg">{syncStatusMsg}</div>
            </div>
          </div>
        </div>
      )}

      {importModalOpen && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-head">
              <h3>Import 2022 Booth Data (487 Booths)</h3>
              <button className="icon-btn" onClick={() => setImportModalOpen(false)}>&times;</button>
            </div>
            <div className="modal-body">
              <p className="help">
                Upload exported 487-booth CSV/JSON (columns: <code>pc_no, winner, bjp, sp, bsp, total_voters, margin</code>) to merge instantly into every Polling Station.
              </p>
              <input type="file" accept=".csv,.json" onChange={(e) => handleImport2022(e.target.files[0])} />
              <div className="modal-actions">
                <button className="btn btn-outline-dark" onClick={() => {
                  setData2022({});
                  localStorage.removeItem(STORAGE_2022);
                  setImportStatusMsg("Cleared imported 2022 data.");
                }}>Clear Imported 2022 Data</button>
              </div>
              <div className="status-msg">{importStatusMsg}</div>
            </div>
          </div>
        </div>
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </>
  );
}
