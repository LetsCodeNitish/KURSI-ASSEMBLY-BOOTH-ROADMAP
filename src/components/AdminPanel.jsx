import React, { useState } from "react";

export default function AdminPanel({
  mode, // "admin" | "tracker"
  currentUser,
  users,
  visits,
  stations,
  lang,
  onClose,
  onCreateUser,
  onOpenStation,
}) {
  const [newUser, setNewUser] = useState("");
  const [newName, setNewName] = useState("");
  const [newPass, setNewPass] = useState("");
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const handleAdd = (e) => {
    e.preventDefault();
    const u = newUser.trim();
    if (!/^\d{10}$/.test(u)) {
      setErr(lang === "hi" ? "यूज़रनेम केवल 10 अंकों का मोबाइल नंबर होना चाहिए।" : "Username must be a 10-digit mobile number only.");
      return;
    }
    if (!newName.trim()) {
      setErr(lang === "hi" ? "कृपया नाम दर्ज करें।" : "Please enter user's full name.");
      return;
    }
    if (newPass.length < 3) {
      setErr(lang === "hi" ? "पासवर्ड कम से कम 3 अक्षर का रखें।" : "Password must be at least 3 characters.");
      return;
    }
    if (users.some((x) => String(x.username) === u)) {
      setErr(lang === "hi" ? "यह मोबाइल नंबर पहले से मौजूद है।" : "This 10-digit username already exists.");
      return;
    }
    setErr("");
    onCreateUser({
      username: u,
      name: newName.trim(),
      password: newPass,
      role: "user",
      createdAt: new Date().toISOString(),
    });
    setOkMsg(lang === "hi" ? `यूज़र बनाया गया: ${newName.trim()} (${u})` : `Created user: ${newName.trim()} (${u})`);
    setNewUser("");
    setNewName("");
    setNewPass("");
  };

  // Group visited polling stations by user
  const userStats = users.map((u) => {
    const list = stations.filter((st) => {
      const v = visits[st.pcNo];
      return v && v.status === "visited" && String(v.visitedByUsername || "") === String(u.username);
    });
    return { user: u, visitedStations: list };
  });

  return (
    <div className="modal-backdrop">
      <div className="modal" style={{ maxWidth: 620 }}>
        <div className="modal-head">
          <h3>
            {mode === "admin"
              ? lang === "hi" ? "एडमिन पैनल — यूज़र प्रबंधन" : "Admin Panel — Manage Team Users"
              : lang === "hi" ? "टीम विज़िट ट्रैकर (किसने कौन सा बूथ देखा)" : "Team Visit Tracker"}
          </h3>
          <button className="icon-btn" onClick={onClose}>&times;</button>
        </div>

        <div className="modal-body" style={{ maxHeight: "76dvh", overflowY: "auto" }}>
          {mode === "admin" && currentUser.role === "admin" && (
            <>
              <form onSubmit={handleAdd} className="info-box">
                <h4>{lang === "hi" ? "नया यूज़र बनाएं (10-अंक मोबाइल नंबर)" : "Create New User (10-digit Username)"}</h4>
                <div className="form-row">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder={lang === "hi" ? "10 अंकों का नंबर (यूज़रनेम)" : "10-digit mobile (Username)"}
                    value={newUser}
                    onChange={(e) => setNewUser(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  />
                  <input
                    type="text"
                    placeholder={lang === "hi" ? "पूरा नाम" : "Full Name"}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="text"
                    placeholder={lang === "hi" ? "पासवर्ड" : "Password"}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                  />
                  <button type="submit" className="btn btn-saffron" style={{ flexShrink: 0 }}>
                    {lang === "hi" ? "+ यूज़र बनाएं" : "+ Create User"}
                  </button>
                </div>
                {err && <div className="login-err" style={{ marginTop: 6 }}>{err}</div>}
                {okMsg && <div style={{ color: "#15803d", fontSize: 12, fontWeight: 700, marginTop: 6 }}>{okMsg}</div>}
              </form>

              <div className="info-box">
                <h4>{lang === "hi" ? `सभी यूज़र (${users.length})` : `All Team Accounts (${users.length})`}</h4>
                {users.map((u) => (
                  <div key={u.username} className="contact-item">
                    <div>
                      <strong>{u.name}</strong>{" "}
                      <span className={`pill ${u.role === "admin" ? "pill-saffron" : "pill-navy"}`}>
                        {u.role.toUpperCase()}
                      </span>
                      <br />
                      <span style={{ color: "#5a6b7c", fontSize: 11.5 }}>
                        ID: <strong>{u.username}</strong> &bull; {lang === "hi" ? "पासवर्ड" : "Pass"}: <code>{u.password}</code>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="info-box">
            <h4>{lang === "hi" ? "यूज़र के अनुसार विज़िट रिपोर्ट" : "Visited Polling Stations by User"}</h4>
            {userStats.map(({ user, visitedStations }) => (
              <div key={user.username} style={{ marginBottom: 10, paddingBottom: 8, borderBottom: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <strong>{user.name} <span style={{ color: "#5a6b7c", fontWeight: 500 }}>({user.username})</span></strong>
                  <span className="pill pill-green">{visitedStations.length} {lang === "hi" ? "पूर्ण" : "visited"}</span>
                </div>
                {visitedStations.length ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {visitedStations.map((st) => (
                      <button
                        key={st.pcNo}
                        type="button"
                        className="pill pill-navy"
                        style={{ border: "none", cursor: "pointer" }}
                        onClick={() => { onOpenStation(st.pcNo); onClose(); }}
                      >
                        PS #{st.pcNo} ({st.pcName})
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: "#64748b" }}>
                    {lang === "hi" ? "अभी कोई बूथ विज़िट नहीं किया गया।" : "No polling stations visited yet."}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
