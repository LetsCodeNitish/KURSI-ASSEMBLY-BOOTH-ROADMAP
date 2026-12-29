/**
 * Google Apps Script — Multi-User Sync Receiver for Kursi AC-266 Booth Roadmap
 *
 * Sheet Tabs Managed Automatically:
 *   1. Sheet1 -> Shared booth visits (visible to all users)
 *   2. Users  -> Admin-created team accounts (10-digit username, name, password, role)
 *
 * SETUP:
 *   Extensions -> Apps Script -> paste this entire file -> Save ->
 *   Deploy -> Manage deployments -> Edit -> New version -> Deploy (Anyone).
 */

const SHEET_NAME = "Sheet1";
const USERS_SHEET = "Users";

const HEADERS = [
  "Block",
  "Gram Panchayat",
  "Address of Polling Station",
  "Booth Number",
  "Responsible Person Details",
  "Phone Number",
  "Remarks",
  "PS No",
  "Status",
  "Visited By Name",
  "Visited By Username",
  "Updated At",
  "Lat",
  "Lng",
];

const USER_HEADERS = ["Username", "Name", "Password", "Role", "Created At"];

function getOrCreateSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sh;
}

function setupHeaders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  getOrCreateSheet(ss, SHEET_NAME, HEADERS);
  getOrCreateSheet(ss, USERS_SHEET, USER_HEADERS);
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const visitSh = getOrCreateSheet(ss, SHEET_NAME, HEADERS);
    const userSh = getOrCreateSheet(ss, USERS_SHEET, USER_HEADERS);

    const vRows = visitSh.getLastRow() > 1
      ? visitSh.getRange(2, 1, visitSh.getLastRow() - 1, HEADERS.length).getValues()
      : [];
    const uRows = userSh.getLastRow() > 1
      ? userSh.getRange(2, 1, userSh.getLastRow() - 1, USER_HEADERS.length).getValues()
      : [];

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        message: "Kursi-266 Multi-User Google Sheet sync is live!",
        visits: vRows,
        users: uRows.map((r) => ({
          username: String(r[0]),
          name: String(r[1]),
          password: String(r[2]),
          role: String(r[3] || "user"),
          createdAt: String(r[4] || ""),
        })),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || "{}");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const visitSh = getOrCreateSheet(ss, SHEET_NAME, HEADERS);
    const userSh = getOrCreateSheet(ss, USERS_SHEET, USER_HEADERS);

    // Sync team users created by Admin
    if (payload.action === "upsert_user" && payload.user) {
      const u = payload.user;
      const lr = userSh.getLastRow();
      let foundRow = 0;
      if (lr > 1) {
        const uCol = userSh.getRange(2, 1, lr - 1, 1).getValues();
        uCol.forEach((r, idx) => {
          if (String(r[0]) === String(u.username)) foundRow = idx + 2;
        });
      }
      const vals = [String(u.username), u.name, String(u.password), u.role || "user", u.createdAt || new Date().toISOString()];
      if (foundRow) userSh.getRange(foundRow, 1, 1, USER_HEADERS.length).setValues([vals]);
      else userSh.appendRow(vals);
      return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
    }

    // Clear visit rows safely
    if (payload.action === "clear") {
      const lr = visitSh.getLastRow();
      if (lr > 1) visitSh.deleteRows(2, lr - 1);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, cleared: true })).setMimeType(ContentService.MimeType.JSON);
    }

    // Upsert shared visit rows (keyed by PS No = col 8)
    const rows = payload.rows || [];
    const existing = {};
    const lastRow = visitSh.getLastRow();
    if (lastRow > 1) {
      const psCol = visitSh.getRange(2, 8, lastRow - 1, 1).getValues();
      psCol.forEach((r, idx) => {
        existing[String(r[0])] = idx + 2;
      });
    }

    rows.forEach((r) => {
      const contacts = r.contacts || [];
      const personDetails = contacts
        .map((c) => `[${c.booth || "All Booths"}] ${c.name}${c.role ? " - " + c.role : ""}`.trim())
        .join(" | ");
      const phones = contacts.map((c) => c.mobile || "").filter(Boolean).join(" | ");
      const remarksText = (r.remarks || []).map((m) => `[${m.ts}] ${m.text}`).join(" | ");

      const vals = [
        r.block,
        r.gpMapped,
        r.address || r.pcName,
        r.boothNumbers,
        personDetails,
        phones,
        remarksText,
        r.pcNo,
        r.status,
        r.visitedByName || "",
        r.visitedByUsername || "",
        r.updatedAt,
        r.lat,
        r.lng,
      ];

      const rowIdx = existing[String(r.pcNo)];
      if (rowIdx) visitSh.getRange(rowIdx, 1, 1, HEADERS.length).setValues([vals]);
      else {
        visitSh.appendRow(vals);
        existing[String(r.pcNo)] = visitSh.getLastRow();
      }
    });

    return ContentService.createTextOutput(JSON.stringify({ ok: true, count: rows.length })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}
