/**
 * Google Apps Script — Live Sync Receiver for Kursi AC-266 Booth Roadmap Dashboard
 *
 * EXACT SHEET COLUMNS:
 * Block | Gram Panchayat | Address of Polling Station | Booth Number |
 * Responsible Person Details | Phone Number | Remarks | PS No | Status | Updated At | Lat | Lng
 *
 * SETUP:
 * 1. Open your Google Sheet -> Extensions -> Apps Script -> paste this file -> Save.
 * 2. Click Deploy -> New deployment -> Web app:
 *      Execute as: Me
 *      Who has access: Anyone
 * 3. Copy the Web App URL (https://script.google.com/macros/s/.../exec)
 * 4. Paste it inside the dashboard under "Sync" -> Save URL.
 */

const SHEET_NAME = "Sheet1";

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, message: "Kursi-266 Google Sheet sync is live!" })
  ).setMimeType(ContentService.MimeType.JSON);
}

function setupHeaders() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  }
}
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
  "Updated At",
  "Lat",
  "Lng",
];

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || "{}");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
      sheet.appendRow(HEADERS);
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
      sheet.setFrozenRows(1);
    }

    // Clear all visit rows while keeping column headers intact
    if (payload.action === "clear") {
      const lr = sheet.getLastRow();
      if (lr > 1) {
        sheet.deleteRows(2, lr - 1);
      }
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, cleared: true })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const rows = payload.rows || [];

    // Index existing rows by PS No (column 8)
    const existing = {};
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const psCol = sheet.getRange(2, 8, lastRow - 1, 1).getValues();
      psCol.forEach((r, idx) => {
        existing[String(r[0])] = idx + 2;
      });
    }

    rows.forEach((r) => {
      const contacts = r.contacts || [];
      const personDetails = contacts
        .map((c) => `[${c.booth || "All Booths"}] ${c.name}${c.role ? " - " + c.role : ""}`.trim())
        .join(" | ");
      const phones = contacts
        .map((c) => c.mobile || "")
        .filter(Boolean)
        .join(" | ");
      const remarksText = (r.remarks || [])
        .map((m) => `[${m.ts}] ${m.text}`)
        .join(" | ");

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
        r.updatedAt,
        r.lat,
        r.lng,
      ];

      const rowIdx = existing[String(r.pcNo)];
      if (rowIdx) {
        sheet.getRange(rowIdx, 1, 1, HEADERS.length).setValues([vals]);
      } else {
        sheet.appendRow(vals);
        existing[String(r.pcNo)] = sheet.getLastRow();
      }
    });

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, count: rows.length })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
