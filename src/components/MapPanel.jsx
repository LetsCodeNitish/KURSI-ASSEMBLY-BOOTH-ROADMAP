import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { haversineKm, statusColor } from "../utils.js";

import { tr } from "../i18n.js";

export default function MapPanel({
  stations,
  boundary,
  visits,
  startLocation,
  origin,
  gpsPos,
  selectedPcNo,
  nextClosest,
  onSelectStation,
  visibleMobile,
  lang = "en",
  currentUser,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});
  const gpsMarkerRef = useRef(null);
  const routeRef = useRef(null);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, { zoomControl: true }).setView(
      [startLocation.lat, startLocation.lng],
      12
    );
    const googleStreet = L.tileLayer(
      "https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
      { subdomains: ["0", "1", "2", "3"], maxZoom: 20, attribution: "&copy; Google Maps" }
    );
    const googleHybrid = L.tileLayer(
      "https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
      { subdomains: ["0", "1", "2", "3"], maxZoom: 20, attribution: "&copy; Google Satellite" }
    );
    const googleTerrain = L.tileLayer(
      "https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}",
      { subdomains: ["0", "1", "2", "3"], maxZoom: 20, attribution: "&copy; Google Terrain" }
    );
    const osmBackup = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    });

    googleStreet.addTo(map);
    L.control.layers(
      {
        "Google Map (Roads)": googleStreet,
        "Google Satellite + Labels": googleHybrid,
        "Google Terrain": googleTerrain,
        "OpenStreetMap": osmBackup,
      },
      null,
      { position: "topleft", collapsed: true }
    ).addTo(map);

    if (Array.isArray(boundary) && boundary.length > 3) {
      const poly = L.polygon(boundary, {
        color: "#14283c",
        weight: 2.5,
        fillColor: "#14283c",
        fillOpacity: 0.02,
      }).addTo(map);
      map.fitBounds(poly.getBounds(), { padding: [18, 18] });
    }

    L.circleMarker([startLocation.lat, startLocation.lng], {
      radius: 10,
      color: "#d9731a",
      weight: 3,
      fillColor: "#14283c",
      fillOpacity: 1,
    })
      .addTo(map)
      .bindPopup(
        `<strong>&#x2B50; Candidate Daily Start Point</strong><br/>Lat: ${startLocation.lat.toFixed(5)}, Lng: ${startLocation.lng.toFixed(5)}<br/><a href="${startLocation.resolvedUrl}" target="_blank" rel="noopener">Open in Google Maps</a>`
      );

    stations.forEach((st) => {
      const m = L.circleMarker([st.lat, st.lng], {
        radius: 7,
        color: "#ffffff",
        weight: 1.5,
        fillColor: statusColor(visits[st.pcNo]?.status || "not_visited"),
        fillOpacity: 0.92,
      }).addTo(map);
      m.bindTooltip(
        `<strong>PS #${st.pcNo}</strong> — ${st.pcName}<br/>Booths: ${st.boothNumbers.join(", ")}`,
        { direction: "top", offset: [0, -6] }
      );
      m.on("click", () => onSelectStation(st.pcNo, false));
      markersRef.current[st.pcNo] = m;
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = {};
    };
  }, []);

  // Update marker colors & selection ring
  useEffect(() => {
    stations.forEach((st) => {
      const m = markersRef.current[st.pcNo];
      if (!m) return;
      const vRec = visits[st.pcNo];
      const stStatus = vRec?.status || "not_visited";
      const isOther =
        stStatus === "visited" &&
        currentUser &&
        String(vRec?.visitedByUsername || "") !== "" &&
        String(vRec?.visitedByUsername) !== String(currentUser.username);
      const isSel = st.pcNo === selectedPcNo;
      m.setStyle({
        fillColor: statusColor(stStatus, isOther),
        radius: isSel ? 11 : 7,
        color: isSel ? "#14283c" : "#ffffff",
        weight: isSel ? 3 : 1.5,
      });
      if (isSel) m.bringToFront();
    });
  }, [visits, selectedPcNo, stations, currentUser]);

  // Update GPS marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (gpsPos) {
      if (!gpsMarkerRef.current) {
        gpsMarkerRef.current = L.circleMarker([gpsPos.lat, gpsPos.lng], {
          radius: 9,
          color: "#fff",
          weight: 2.5,
          fillColor: "#2563eb",
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip("Your Live GPS Location");
      } else {
        gpsMarkerRef.current.setLatLng([gpsPos.lat, gpsPos.lng]);
      }
    } else if (gpsMarkerRef.current) {
      map.removeLayer(gpsMarkerRef.current);
      gpsMarkerRef.current = null;
    }
  }, [gpsPos]);

  // Center & draw route line to selected station
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPcNo) return;
    const st = stations.find((x) => x.pcNo === selectedPcNo);
    if (!st) return;
    if (routeRef.current) map.removeLayer(routeRef.current);
    routeRef.current = L.polyline(
      [
        [origin.lat, origin.lng],
        [st.lat, st.lng],
      ],
      { color: "#14283c", weight: 3, dashArray: "7 6", opacity: 0.85 }
    ).addTo(map);
    map.setView([st.lat, st.lng], Math.max(map.getZoom(), 13), { animate: true });
  }, [selectedPcNo, origin.lat, origin.lng, stations]);

  useEffect(() => {
    if (visibleMobile && mapRef.current) {
      setTimeout(() => mapRef.current?.invalidateSize(), 150);
    }
  }, [visibleMobile]);

  const nextDist = nextClosest
    ? haversineKm(origin.lat, origin.lng, nextClosest.lat, nextClosest.lng).toFixed(1)
    : null;

  return (
    <section className="map-panel">
      <div ref={mapElRef} id="map" />
      <div className="map-legend">
        <span><i className="dot dot-start" /> {tr(lang, "candidateHouse")}</span>
        <span><i className="dot dot-gps" /> {tr(lang, "youGps")}</span>
        <span><i className="dot dot-red" /> {tr(lang, "statusNotVisited")}</span>
        <span><i className="dot dot-yellow" /> {tr(lang, "statusVisiting")}</span>
        <span><i className="dot dot-green" /> {lang === "hi" ? "मेरे द्वारा पूर्ण" : "You Visited"}</span>
        <span><i className="dot dot-orange" /> {lang === "hi" ? "अन्य यूज़र" : "Other User"}</span>
      </div>
      {nextClosest && (
        <div className="floating-next" onClick={() => onSelectStation(nextClosest.pcNo, true)}>
          <strong>&#x279C; {tr(lang, "nextClosestLbl")} ({nextDist} km)</strong>
          <br />
          PS #{nextClosest.pcNo}: {nextClosest.pcName} ({nextClosest.boothCount} {tr(lang, nextClosest.boothCount > 1 ? "booths" : "booth")})
        </div>
      )}
    </section>
  );
}
