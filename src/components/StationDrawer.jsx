import React, { useState, useEffect, useRef } from "react";
import { buildGoogleMapsDirectionsUrl, haversineKm } from "../utils.js";
import { tr, statusLabelTr } from "../i18n.js";

function BarRow({ label, val, total, color }) {
  const pct = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
  return (
    <div className="bar-row">
      <div className="bar-head">
        <span>{label}</span>
        <span>{Number(val).toLocaleString()} ({pct}%)</span>
      </div>
      <div className="bar-bg">
        <div className="bar-fill" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
      </div>
    </div>
  );
}

export default function StationDrawer({
  station,
  visit,
  origin,
  data2022,
  nextRedStation,
  activeTab,
  setActiveTab,
  webhookUrl,
  onClose,
  onSetStatus,
  onAddContact,
  onDelContact,
  onAddRemark,
  onDelRemark,
  onSaveVisit,
  onVisitNext,
  lang = "en",
  currentUser,
}) {
  const [cBooth, setCBooth] = useState("All Booths");
  const [cName, setCName] = useState("");
  const [cMobile, setCMobile] = useState("");
  const [cRole, setCRole] = useState("");
  const [cErr, setCErr] = useState("");
  const [rText, setRText] = useState("");
  const bodyRef = useRef(null);

  useEffect(() => {
    setCBooth("All Booths");
    setCName("");
    setCMobile("");
    setCRole("");
    setCErr("");
    setRText("");
  }, [station?.pcNo]);

  if (!station) return null;

  const v = visit || { status: "not_visited", contacts: [], remarks: [] };
  const visitedByOther =
    v.status === "visited" &&
    currentUser &&
    v.visitedByUsername &&
    String(v.visitedByUsername) !== String(currentUser.username);
  const distKm = haversineKm(origin.lat, origin.lng, station.lat, station.lng).toFixed(2);
  const gMapsUrl = buildGoogleMapsDirectionsUrl(origin, station);
  const h24 = station.history2024;
  const h22 = data2022[station.pcNo] || station.history2022;
  const pri = station.pri2021;
  const caste = station.casteAggregate;

  const handleAddContact = () => {
    if (!cName.trim()) {
      setCErr(lang === "hi" ? "कृपया नाम दर्ज करें।" : "Please enter responsible person's name.");
      return;
    }
    const cleanPhone = cMobile.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      setCErr(lang === "hi" ? "केवल 10 अंकों का मोबाइल नंबर ही मान्य है।" : "Mobile number must be exactly 10 digits.");
      return;
    }
    setCErr("");
    onAddContact(station.pcNo, {
      booth: cBooth,
      name: cName.trim(),
      mobile: cleanPhone,
      role: cRole.trim(),
      addedBy: currentUser?.name || "",
      ts: new Date().toLocaleString(),
    });
    setCName("");
    setCMobile("");
    setCRole("");
  };

  const handleAddRemark = () => {
    if (!rText.trim()) return;
    onAddRemark(station.pcNo, {
      text: rText.trim(),
      addedBy: currentUser?.name || "",
      ts: new Date().toLocaleString(),
    });
    setRText("");
  };

  const handleSave = () => {
    let pendingContact = null;
    if (cName.trim() || cMobile.trim()) {
      const cleanPhone = cMobile.replace(/\D/g, "");
      if (!cName.trim() || !/^\d{10}$/.test(cleanPhone)) {
        setCErr(lang === "hi" ? "नाम और सही 10 अंकों का मोबाइल नंबर दर्ज करें।" : "Enter name and a valid 10-digit mobile number.");
        return;
      }
      setCErr("");
      pendingContact = {
        booth: cBooth,
        name: cName.trim(),
        mobile: cleanPhone,
        role: cRole.trim(),
        addedBy: currentUser?.name || "",
        ts: new Date().toLocaleString(),
      };
    }
    const pendingRemark = rText.trim()
      ? { text: rText.trim(), addedBy: currentUser?.name || "", ts: new Date().toLocaleString() }
      : null;
    onSaveVisit(station, pendingContact, pendingRemark);
    if (pendingContact) {
      setCName("");
      setCMobile("");
      setCRole("");
    }
    if (pendingRemark) setRText("");
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer open" aria-hidden="false">
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <div className="drawer-kicker-row">
              <span className="ps-pill-big">PS #{station.pcNo}</span>
              <span className="booth-pill-big">
                Booth{station.boothCount > 1 ? "s" : ""}: {station.boothNumbers.join(", ")}
              </span>
              <span style={{ fontSize: 11, color: "#cbd5e1", fontWeight: 700 }}>
                {station.block} &bull; {station.areaType}
              </span>
            </div>
            <h2>{station.pcName}{station.lgdGp ? ` (${station.lgdGp})` : ""}</h2>
            <div className="drawer-sub">{station.address || station.gpMapped}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">&times;</button>
        </div>

        <div className="status-bar">
          <button className="sbtn sbtn-yellow" onClick={() => onSetStatus(station.pcNo, "visiting", false)}>
            {tr(lang, "btnStartVisiting")}
          </button>
          <button className="sbtn sbtn-green" onClick={() => onSetStatus(station.pcNo, "visited", true)}>
            {tr(lang, "btnMarkVisited")}
          </button>
          <button className="sbtn sbtn-red" onClick={() => onSetStatus(station.pcNo, "not_visited", false)}>
            {tr(lang, "btnMarkNotVisited")}
          </button>
          <a className="sbtn sbtn-maps" href={gMapsUrl} target="_blank" rel="noopener">
            {tr(lang, "btnGoogleMaps")}
          </a>
        </div>

        <div className="drawer-tabs">
          {[
            ["overview", tr(lang, "tabOverview")],
            ["history", tr(lang, "tabHistory")],
            ["strategy", tr(lang, "tabStrategy")],
            ["social", tr(lang, "tabSocial")],
            ["visit", tr(lang, "tabVisit")],
          ].map(([id, lbl]) => (
            <button
              key={id}
              className={`dtab ${activeTab === id ? "active" : ""}`}
              onClick={() => setActiveTab(id)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="drawer-body" ref={bodyRef}>
          {visitedByOther && (
            <div className="other-user-banner">
              <strong>&#x1F7E0; {lang === "hi" ? "अन्य यूज़र द्वारा विज़िट किया गया:" : "Visited by another user:"}</strong>{" "}
              {v.visitedByName} ({v.visitedByUsername})
            </div>
          )}
          {activeTab === "overview" && (
            <>
              <div className="info-box">
                <h4>{tr(lang, "snapTitle")}</h4>
                <div className="info-grid">
                  <div className="stat-mini"><div className="v">{statusLabelTr(lang, v.status)}</div><div className="l">{tr(lang, "visitStatus")}</div></div>
                  <div className="stat-mini"><div className="v">{distKm} km</div><div className="l">{tr(lang, "from")}: {origin.label}</div></div>
                  <div className="stat-mini"><div className="v">{station.boothCount}</div><div className="l">{tr(lang, "currentBooths")}</div></div>
                  <div className="stat-mini"><div className="v">{h24 ? h24.totalPolled.toLocaleString() : "—"}</div><div className="l">{tr(lang, "polled2024")}</div></div>
                </div>
              </div>
              {station.ssr2027 && (
                <div className="info-box">
                  <h4>{tr(lang, "ssrTitle")}</h4>
                  <div className="info-grid">
                    <div className="stat-mini"><div className="v">{station.ssr2027.electors.toLocaleString()}</div><div className="l">{tr(lang, "draftElectors")}</div></div>
                    <div className="stat-mini"><div className="v">{station.ssr2027.womenPer1000}</div><div className="l">{tr(lang, "womenPer1000")}</div></div>
                    <div className="stat-mini"><div className="v">{station.ssr2027.youthPct}%</div><div className="l">{tr(lang, "youthShare")}</div></div>
                    <div className="stat-mini"><div className="v">{station.ssr2027.seniorPct}%</div><div className="l">{tr(lang, "seniorShare")}</div></div>
                  </div>
                </div>
              )}
              <div className="info-box">
                <h4>{tr(lang, "boothsInside")} ({station.boothCount})</h4>
                {station.booths.map((b) => (
                  <div key={b.boothNo} className="booth-item">
                    <strong>{tr(lang, "booth")} #{b.boothNo}</strong> &mdash; {b.building}
                    <br />
                    <span style={{ color: "#5a6b7c" }}>{tr(lang, "areas")}: {b.pollingAreas || "—"}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === "history" && (
            <>
              {h22 && h22.booths ? (
                <div className="info-box">
                  <h4>{tr(lang, "vs2022")} ({h22.boothCount2022} {tr(lang, "booths")}{h22.electors ? ` • ${h22.electors.toLocaleString()} ${tr(lang, "draftElectors")}` : ""})</h4>
                  <div className="info-grid" style={{ marginBottom: 8 }}>
                    <div className="stat-mini" style={{ borderLeft: "3px solid #16a34a" }}>
                      <div className="v" style={{ fontSize: 13.5 }}>{h22.winnerParty || h22.winner || "—"}: {Number(h22.winnerVotes || 0).toLocaleString()}</div>
                      <div className="l">{tr(lang, "winner")} &bull; {h22.winnerName || ""}</div>
                    </div>
                    <div className="stat-mini" style={{ borderLeft: "3px solid #d9731a" }}>
                      <div className="v" style={{ fontSize: 13.5 }}>{h22.runnerUpParty || "—"}: {Number(h22.runnerUpVotes || 0).toLocaleString()}</div>
                      <div className="l">{tr(lang, "runnerUp")} &bull; {h22.runnerUpName || ""}</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: "#14283c", fontWeight: 700, marginBottom: 6 }}>
                    {tr(lang, "margin")}: {h22.winnerMargin !== undefined ? `+${Number(h22.winnerMargin).toLocaleString()}` : "—"} &bull; {tr(lang, "boothWins")}: {Object.entries(h22.partyWins || {}).map(([p, c]) => `${p}: ${c}`).join(" · ")}
                  </div>
                  {h22.bjp !== undefined && (() => {
                    const valid22 = (h22.bjp + h22.sp + h22.bsp + (h22.aimim || 0) + (h22.inc || 0) + (h22.oth || 0)) || 1;
                    return (
                      <>
                        <BarRow label="BJP (Sakendra Pratap)" val={h22.bjp} total={valid22} color="#d9731a" />
                        <BarRow label="SP (Rakesh Verma)" val={h22.sp} total={valid22} color="#b83227" />
                        <BarRow label="BSP (Meeta Gautam)" val={h22.bsp} total={valid22} color="#2563a6" />
                        <div style={{ fontSize: 11, color: "#5a6b7c", margin: "4px 0 8px 0" }}>
                          Turnout: <strong>{(h22.turnout || 0).toLocaleString()}</strong> ({h22.turnoutPct || 0}%) &bull; NOTA: {h22.nota || 0} &bull; AIMIM: {h22.aimim || 0} &bull; INC: {h22.inc || 0}
                        </div>
                      </>
                    );
                  })()}
                  {h22.booths.map((b) => (
                    <div
                      key={b.boothNo}
                      className="booth-item"
                      style={{ borderLeftColor: b.winnerParty === "BJP" ? "#d9731a" : b.winnerParty === "SP" ? "#b83227" : b.winnerParty === "BSP" ? "#2563a6" : "#64748b" }}
                    >
                      <strong>2022 PS {b.boothNo}</strong> &mdash;{" "}
                      <span className={`pill ${b.winnerParty === "BJP" ? "pill-saffron" : b.winnerParty === "SP" ? "pill-red" : "pill-navy"}`}>
                        {b.winnerParty} {Number(b.winnerVotes || 0).toLocaleString()}
                      </span>{" "}
                      <span style={{ fontSize: 11, color: "#5a6b7c" }}>vs</span>{" "}
                      <span className="pill">{b.runnerUpParty || "—"} {Number(b.runnerUpVotes || 0).toLocaleString()}</span>{" "}
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#14283c" }}>({b.marginLabel})</span>
                      <br />
                      <span style={{ color: "#5a6b7c", fontSize: 11.2 }}>{b.school}{b.electors ? ` • ${b.electors} electors` : ""}</span>
                    </div>
                  ))}
                </div>
              ) : h22 ? (
                <div className="info-box">
                  <h4>2022 Vidhan Sabha</h4>
                  <div className="info-grid">
                    <div className="stat-mini"><div className="v">{h22.winner || "—"}</div><div className="l">2022 Winner</div></div>
                    <div className="stat-mini"><div className="v">{h22.margin ?? "—"}</div><div className="l">2022 Margin</div></div>
                    <div className="stat-mini"><div className="v">{h22.bjp ?? "—"}</div><div className="l">BJP Votes</div></div>
                    <div className="stat-mini"><div className="v">{h22.sp ?? "—"}</div><div className="l">SP Votes</div></div>
                    <div className="stat-mini"><div className="v">{h22.bsp ?? "—"}</div><div className="l">BSP Votes</div></div>
                    <div className="stat-mini"><div className="v">{h22.totalVoters ?? "—"}</div><div className="l">Total Voters / Polled</div></div>
                  </div>
                </div>
              ) : null}

              {h24 ? (
                <div className="info-box">
                  <h4>2024 Lok Sabha Form-20 ({h24.boothCount2024} Booths: {h24.booths2024.join(", ")})</h4>
                  <div className="info-grid" style={{ marginBottom: 10 }}>
                    <div className="stat-mini"><div className="v">{h24.leader}</div><div className="l">2024 Leader</div></div>
                    <div className="stat-mini">
                      <div className="v" style={{ color: h24.bjpMinusInc >= 0 ? "#15803d" : "#b91c1c" }}>
                        {h24.bjpMinusInc >= 0 ? "+" : ""}{h24.bjpMinusInc}
                      </div>
                      <div className="l">BJP − INC Margin</div>
                    </div>
                  </div>
                  <BarRow label="BJP" val={h24.bjp} total={h24.valid} color="#d9731a" />
                  <BarRow label="INC / INDIA" val={h24.inc} total={h24.valid} color="#b83227" />
                  <BarRow label="BSP" val={h24.bsp} total={h24.valid} color="#2563a6" />
                  <BarRow label="Others" val={h24.oth} total={h24.valid} color="#64748b" />
                  <div style={{ fontSize: 11, color: "#5a6b7c", marginTop: 6 }}>
                    Valid: <strong>{h24.valid.toLocaleString()}</strong> &bull; NOTA: {h24.nota} &bull; Total Polled: {h24.totalPolled.toLocaleString()}
                    {station.splitNew2025 && (
                      <><br /><strong style={{ color: "#9a3412" }}>&#x26A0; Newly split polling centre in 2025/26 roll.</strong></>
                    )}
                  </div>
                </div>
              ) : (
                <div className="info-box"><p>2024 Form-20 match unavailable.</p></div>
              )}
            </>
          )}

          {activeTab === "strategy" && (
            <>
              <div className="info-box">
                <h4>{tr(lang, "howToWin")}</h4>
                <p style={{ fontWeight: 600, color: "#14283c" }}>{station.strategy}</p>
              </div>
              {pri ? (
                <div className="info-box">
                  <h4>{tr(lang, "priTitle")}</h4>
                  <div style={{ fontSize: 12.2, display: "grid", gap: 6 }}>
                    <div><strong>{tr(lang, "reservation")}:</strong> {pri.reservation || "—"} &bull; <strong>{tr(lang, "pollPct")}:</strong> {pri.gpPollPct2021 || "—"}% &bull; <strong>{tr(lang, "gpElectors")}:</strong> {pri.gpElectors2021 || "—"}</div>
                    <div>
                      <strong>{tr(lang, "pradhan")}:</strong> {pri.pradhanName || "—"} ({pri.pradhanVotes || "—"})
                      {pri.pradhanMobile ? <> &bull; <a className="tel-link" href={`tel:${pri.pradhanMobile}`}>&#x260E; {pri.pradhanMobile}</a></> : ""}
                    </div>
                    <div>
                      <strong>{tr(lang, "runnerUp")}:</strong> {pri.runnerUpName || "—"} ({pri.runnerUpVotes || "—"})
                      {pri.runnerUpMobile ? <> &bull; <a className="tel-link" href={`tel:${pri.runnerUpMobile}`}>&#x260E; {pri.runnerUpMobile}</a></> : ""}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="info-box"><p style={{ color: "#5a6b7c" }}>{tr(lang, "urbanNote")}</p></div>
              )}
            </>
          )}

          {activeTab === "social" && (
            <>
              <div className="warn-note">
                <strong>{tr(lang, "privacyNote")}</strong>
              </div>
              {caste ? (
                <div className="info-box">
                  <h4>{tr(lang, "socialTitle")} ({station.gpMapped})</h4>
                  <BarRow label="OBC" val={caste.obc} total={caste.total} color="#d9731a" />
                  <BarRow label="SC" val={caste.sc} total={caste.total} color="#2563a6" />
                  <BarRow label={lang === "hi" ? "सामान्य" : "General"} val={caste.gen} total={caste.total} color="#16a34a" />
                  <div style={{ fontSize: 11, color: "#5a6b7c", marginTop: 6 }}>{tr(lang, "totalGpBase")}: <strong>{caste.total.toLocaleString()}</strong></div>
                </div>
              ) : (
                <div className="info-box"><p style={{ color: "#5a6b7c" }}>{tr(lang, "noSocialData")}</p></div>
              )}
            </>
          )}

          {activeTab === "visit" && (
            <>
              {v._justSaved && (
                <div className="saved-banner">
                  <div className="saved-title">{tr(lang, "savedTitle")}</div>
                  <div className="saved-sub">
                    {webhookUrl ? tr(lang, "savedSynced") : tr(lang, "savedLocal")}
                  </div>
                  {nextRedStation ? (
                    <div className="next-prompt">
                      <div>
                        <span className="next-lbl">
                          {tr(lang, "nextStationLbl")} ({haversineKm(origin.lat, origin.lng, nextRedStation.lat, nextRedStation.lng).toFixed(1)} km)
                        </span>
                        <br />
                        <strong>PS #{nextRedStation.pcNo}: {nextRedStation.pcName}</strong> ({nextRedStation.boothCount} {tr(lang, "booths")})
                      </div>
                      <button className="btn btn-saffron" onClick={() => onVisitNext(nextRedStation.pcNo)}>
                        {tr(lang, "visitNextBtn")}
                      </button>
                    </div>
                  ) : (
                    <div className="next-prompt"><strong>{tr(lang, "allDone")}</strong></div>
                  )}
                </div>
              )}

              <div className="info-box">
                <h4>{tr(lang, "addPersonTitle")}</h4>
                <label className="field-lbl" style={{ display: "block", marginBottom: 4 }}>
                  {tr(lang, "selectBooth")}
                </label>
                <select
                  value={cBooth}
                  onChange={(e) => setCBooth(e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12.5, marginBottom: 6, background: "#fff" }}
                >
                  <option value="All Booths">{tr(lang, "allBooths")} ({station.boothNumbers.join(", ")})</option>
                  {station.booths.map((b) => (
                    <option key={b.boothNo} value={`Booth #${b.boothNo}`}>
                      {tr(lang, "booth")} #{b.boothNo} — {b.pollingAreas || b.building}
                    </option>
                  ))}
                </select>
                <div className="form-row">
                  <input type="text" placeholder={tr(lang, "namePh")} value={cName} onChange={(e) => setCName(e.target.value)} />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder={tr(lang, "mobilePh")}
                    value={cMobile}
                    onChange={(e) => setCMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  />
                </div>
                {cErr && <div className="login-err" style={{ marginBottom: 6 }}>{cErr}</div>}
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <input type="text" placeholder={tr(lang, "rolePh")} value={cRole} onChange={(e) => setCRole(e.target.value)} />
                  <button className="btn btn-navy" style={{ flexShrink: 0 }} onClick={handleAddContact}>{tr(lang, "addBtn")}</button>
                </div>
                <div>
                  {(v.contacts || []).length ? (
                    v.contacts.map((c, i) => (
                      <div key={i} className="contact-item">
                        <div>
                          <span className="pill pill-saffron" style={{ marginRight: 4 }}>{c.booth || tr(lang, "allBooths")}</span>
                          <strong>{c.name}</strong>
                          {c.mobile && <> &bull; <a className="tel-link" href={`tel:${c.mobile}`}>{c.mobile}</a></>}
                          <br />
                          <span style={{ color: "#5a6b7c" }}>{c.role || ""}{c.addedBy ? ` • ${c.addedBy}` : ""}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p style={{ color: "#64748b", fontSize: 12 }}>{tr(lang, "noContacts")}</p>
                  )}
                </div>
              </div>

              <div className="info-box">
                <h4>{tr(lang, "addRemarksTitle")}</h4>
                <textarea rows={2} placeholder={tr(lang, "remarkPh")} value={rText} onChange={(e) => setRText(e.target.value)} />
                <div style={{ display: "flex", gap: 6, margin: "7px 0 9px 0" }}>
                  <button className="btn btn-navy" onClick={handleAddRemark}>{tr(lang, "addRemarkBtn")}</button>
                  <button className="btn btn-green-solid" onClick={handleSave}>{tr(lang, "saveBtn")}</button>
                </div>
                <div>
                  {(v.remarks || []).length ? (
                    v.remarks.map((r, i) => (
                      <div key={i} className="remark-item">
                        <div>
                          {r.text}
                          <br />
                          <span style={{ fontSize: 10.5, color: "#64748b" }}>{r.ts}{r.addedBy ? ` • ${r.addedBy}` : ""}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p style={{ color: "#64748b", fontSize: 12 }}>{tr(lang, "noRemarks")}</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
