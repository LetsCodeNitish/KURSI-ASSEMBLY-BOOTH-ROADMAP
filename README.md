# AC-266 Kursi Assembly Booth Roadmap

Interactive, mobile-responsive polling station roadmap and field-visit tracker for **266 – Kursi Assembly Constituency (Barabanki, Uttar Pradesh)**.

## Key Features
- **298 Polling Stations / 497 Booths** (DEO Barabanki roll) with exact `PS #`, booth numbers, buildings, blocks, Gram Panchayats, and village coverage.
- **Exact AC-266 Kursi boundary polygon** (`144` vertices) rendered on **Leaflet** with **Street Map**, **Satellite + Labels**, and **Landscape / Terrain** layer switcher.
- **All 487 / 487 2022 Vidhan Sabha booths** matched alongside **2024 Lok Sabha Form-20** booth results and aggregate GP social benchmarks.
- **Smart Daily Routing:** Starts from the **last visited polling station** throughout the day and automatically resets to the fixed **Candidate House start location** at **12:00 AM**. Only **Red (Not Visited)** stations appear for **Next Closest** / **Visit Next Polling Station**.
- **Strict Green Lock:** Once marked **Visited (Green)**, a station stays Green unless explicitly undone via **Mark Not Visited**.
- **Live Google Sheet Sync:** Booth-dropdown responsible person capture + multiple timestamped remarks syncing live via Google Apps Script (`google_sheets_sync.gs`).
- **Mobile & Laptop Responsive:** Full-height `100dvh` layout, Hamburger menu, touch-friendly status bar, and one-tap **Google Maps** turn-by-turn navigation.

## Quick Run
```bash
python3 -m http.server 8080
```
Then open `http://localhost:8080`. Or enable **GitHub Pages** on the `main` branch (`/root`) for instant mobile access anywhere.
