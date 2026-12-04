import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getDatabase, ref, set, update, push, onValue, onDisconnect, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const joinPanel = $("joinPanel"), appPanel = $("appPanel");
let db, auth, uid, teamId, memberName, watchId = null, routePoints = [];
let memberMarkers = new Map(), routeLine = null, map, myMarker = null, routeRef = null;
let joined = false;

const setConnection = (ok, label) => {
  const el = $("connection");
  el.textContent = label;
  el.className = `pill ${ok ? "online" : "offline"}`;
};

function initMap() {
  if (map) return;
  map = L.map("map").setView([11.0168, 76.9558], 15); // Default view: Coimbatore; replace with your campus centre.
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  routeLine = L.polyline([], { color: "#176b4b", weight: 4 }).addTo(map);
}

async function hashTeamCode(code) {
  const bytes = new TextEncoder().encode(code.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function safeText(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}

async function joinTeam() {
  $("joinError").textContent = "";
  const code = $("teamCode").value.trim();
  memberName = $("memberName").value.trim();
  if (code.length < 6 || !memberName) {
    $("joinError").textContent = "Enter a team code (at least 6 characters) and your name/member ID.";
    return;
  }
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith("YOUR_")) {
    $("joinError").textContent = "Firebase is not configured yet. Follow the README setup steps.";
    return;
  }
  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getDatabase(app);
    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
    teamId = await hashTeamCode(code);
    joined = true;
    joinPanel.hidden = true;
    appPanel.hidden = false;
    $("teamLabel").textContent = "Shared team";
    $("memberLabel").textContent = ` · ${memberName}`;
    initMap();
    await set(ref(db, `teams/${teamId}/members/${uid}`), {
      name: memberName, joinedAt: serverTimestamp(), status: "joined"
    });
    onDisconnect(ref(db, `teams/${teamId}/members/${uid}/live`)).remove();
    listenToMembers();
    setConnection(true, "Connected");
  } catch (err) {
    console.error(err);
    $("joinError").textContent = `Could not join: ${err.message}. Check Firebase setup and internet connection.`;
  }
}

function listenToMembers() {
  onValue(ref(db, `teams/${teamId}/members`), snapshot => {
    const members = snapshot.val() || {};
    const list = $("memberList");
    list.innerHTML = "";
    let online = 0;
    for (const [memberUid, data] of Object.entries(members)) {
      if (!data.live) continue;
      online++;
      const lat = Number(data.live.lat), lng = Number(data.live.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const label = data.name || "Surveyor";
      const popup = `<b>${safeText(label)}</b><br>Updated: ${new Date(data.live.updatedAt || Date.now()).toLocaleTimeString()}`;
      if (memberMarkers.has(memberUid)) {
        memberMarkers.get(memberUid).setLatLng([lat, lng]).setPopupContent(popup);
      } else {
        memberMarkers.set(memberUid, L.marker([lat, lng]).addTo(map).bindPopup(popup));
      }
      const li = document.createElement("li");
      li.innerHTML = `<span><i class="member-dot"></i>${safeText(label)}</span><span class="muted">${lat.toFixed(5)}, ${lng.toFixed(5)}</span>`;
      list.appendChild(li);
    }
    for (const [memberUid, marker] of memberMarkers) {
      if (!members[memberUid]?.live) { map.removeLayer(marker); memberMarkers.delete(memberUid); }
    }
    $("onlineCount").textContent = online;
    if (!online) list.innerHTML = '<li class="muted">No active GPS locations yet.</li>';
  }, err => {
    console.error(err); setConnection(false, "Database error");
  });
}

async function startTracking() {
  if (!navigator.geolocation) { alert("GPS location is not supported by this browser."); return; }
  if (!window.isSecureContext) { alert("GPS requires HTTPS. Open your GitHub Pages https:// address."); return; }
  if (watchId !== null) return;
  routePoints = [];
  routeLine.setLatLngs([]);
  const sessionId = push(ref(db, `teams/${teamId}/routes/${uid}`)).key;
  routeRef = ref(db, `teams/${teamId}/routes/${uid}/${sessionId}`);
  await set(routeRef, { memberName, startedAt: serverTimestamp(), points: {} });
  $("trackStatus").textContent = "Recording";
  $("startBtn").disabled = true;
  $("stopBtn").disabled = false;
  $("routeMessage").textContent = "Recording GPS points. Keep this page open during the survey.";
  watchId = navigator.geolocation.watchPosition(async position => {
    const { latitude: lat, longitude: lng, accuracy } = position.coords;
    const point = { lat, lng, accuracy, timestamp: position.timestamp };
    routePoints.push(point);
    routeLine.addLatLng([lat, lng]);
    if (myMarker) myMarker.setLatLng([lat, lng]);
    else myMarker = L.circleMarker([lat, lng], { radius: 8, color: "#176b4b" }).addTo(map).bindPopup("Your location");
    map.setView([lat, lng], Math.max(map.getZoom(), 17));
    $("pointCount").textContent = routePoints.length;
    try {
      const live = ref(db, `teams/${teamId}/members/${uid}/live`);
      await set(live, { lat, lng, accuracy, updatedAt: Date.now() });
      await set(push(ref(db, `teams/${teamId}/routes/${uid}/${sessionId}/points`)), point);
    } catch (err) { console.error("Could not save GPS point", err); }
  }, err => {
    alert(`GPS error: ${err.message}`);
    stopTracking();
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}

async function stopTracking() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (uid && db) {
    await update(ref(db, `teams/${teamId}/members/${uid}`), { status: "stopped" });
    await set(ref(db, `teams/${teamId}/members/${uid}/live`), null);
    if (routeRef) await update(routeRef, { stoppedAt: serverTimestamp() });
  }
  $("trackStatus").textContent = "Stopped";
  $("startBtn").disabled = false;
  $("stopBtn").disabled = true;
  $("routeMessage").textContent = `Saved ${routePoints.length} GPS points in this session.`;
  $("exportBtn").disabled = routePoints.length === 0;
}

function exportGPX() {
  if (!routePoints.length) return;
  const esc = s => String(s).replace(/[&<>"']/g, "");
  const points = routePoints.map(p =>
    `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.timestamp).toISOString()}</time><ele>0</ele></trkpt>`
  ).join("");
  const gpx = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="BioTrack Campus" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(memberName)} route</name><trkseg>${points}</trkseg></trk></gpx>`;
  const blob = new Blob([gpx], { type: "application/gpx+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = `biotrack-${Date.now()}.gpx`; a.click();
  URL.revokeObjectURL(url);
}

$("joinBtn").addEventListener("click", joinTeam);
$("startBtn").addEventListener("click", startTracking);
$("stopBtn").addEventListener("click", stopTracking);
$("exportBtn").addEventListener("click", exportGPX);
$("locateBtn").addEventListener("click", () => {
  if (myMarker) map.setView(myMarker.getLatLng(), 18);
});
$("leaveBtn").addEventListener("click", async () => {
  if (watchId !== null) await stopTracking();
  if (joined) await set(ref(db, `teams/${teamId}/members/${uid}/live`), null);
  location.reload();
});
window.addEventListener("beforeunload", () => {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
});
