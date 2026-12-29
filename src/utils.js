export const SHEET_VIEW_URL =
  "https://docs.google.com/spreadsheets/d/1t7a2_FF85ItBVhhB5wjoezAKRKAvKmKG4UYVdTBVzi0/edit?gid=0#gid=0";

export function todayDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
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

export function statusColor(status, isOtherUser = false) {
  if (status === "visited") return isOtherUser ? "#f97316" : "#16a34a";
  if (status === "visiting") return "#eab308";
  return "#dc2626";
}

export function statusLabel(status) {
  if (status === "visited") return "Visited";
  if (status === "visiting") return "Visiting";
  return "Not Visited";
}

export function buildGoogleMapsDirectionsUrl(origin, st) {
  if (st.coordSource === "block_centroid_approx") return st.googleSearchUrl;
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${st.lat},${st.lng}&travelmode=driving`;
}

export function buildSyncPayload(st, visit) {
  return {
    pcNo: st.pcNo,
    pcName: st.pcName,
    block: st.block,
    gpMapped: st.gpMapped,
    address: st.address || st.pcName,
    boothNumbers: st.boothNumbers.join(", "),
    boothCount: st.boothCount,
    status: visit.status || "not_visited",
    visitedByName: visit.visitedByName || "",
    visitedByUsername: visit.visitedByUsername || "",
    updatedAt: visit.updatedAt || new Date().toISOString(),
    contacts: visit.contacts || [],
    remarks: visit.remarks || [],
    lat: st.lat,
    lng: st.lng,
  };
}

export function exportVisitsCsv(stations, visits) {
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
  stations.forEach((st) => {
    const v = visits[st.pcNo] || { status: "not_visited", contacts: [], remarks: [] };
    const personDetails = (v.contacts || [])
      .map((c) => `[${c.booth || "All Booths"}] ${c.name}${c.role ? " - " + c.role : ""}`.trim())
      .join(" | ");
    const phones = (v.contacts || []).map((c) => c.mobile || "").filter(Boolean).join(" | ");
    const remarks = (v.remarks || []).map((r) => `[${r.ts}] ${r.text}`).join(" | ");
    const row = [
      st.block,
      st.gpMapped,
      st.address || st.pcName,
      st.boothNumbers.join(", "),
      personDetails,
      phones,
      remarks,
      st.pcNo,
      v.status || "not_visited",
      v.updatedAt || "",
      st.lat,
      st.lng,
    ].map((val) => `"${String(val).replace(/"/g, '""')}"`);
    lines.push(row.join(","));
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kursi_266_visits_${todayDateKey()}.csv`;
  a.click();
}
