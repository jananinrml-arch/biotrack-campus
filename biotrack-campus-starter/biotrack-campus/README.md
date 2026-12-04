# BioTrack Campus

A first-version GPS fieldwork web app for a campus survey team (up to 15 members in the intended pilot).

## What this prototype does

- Members join using a shared team code and display name/member ID.
- Uses Firebase Anonymous Authentication.
- Shows each active member's latest GPS position on one Leaflet map.
- Records GPS points during an active tracking session and saves them to Firebase Realtime Database.
- Exports the current device's recorded route as GPX for QGIS.

## Important limitations

1. **Foreground tracking prototype:** Keep the browser page open and the phone screen awake during fieldwork. Mobile browsers may pause GPS when the screen is locked or the page is backgrounded. This is not a guaranteed background tracker.
2. **Shared code is not strong security in this prototype.** It is used to separate team data paths, but the database rules below allow any authenticated user who knows the Firebase project to access team data. Do not use sensitive/private location data or deploy this publicly as a secure system. Before real deployment, add server-side team-code verification (for example, Firebase Cloud Functions) and strict per-team database rules.
3. The team code is hashed in the browser to create a team path, but this is not a substitute for server-side authorisation.
4. GPS accuracy depends on the phone, sky view, buildings and environment. Test accuracy on campus.
5. OpenStreetMap tiles require internet unless you add a separate offline-map solution.
6. Route export currently exports the active browser session held in memory. The full route is also saved point-by-point in Firebase. A later version should fetch all historical sessions for GPX export.

## Project structure

```text
biotrack-campus/
├── index.html
├── README.md
├── database.rules.json
└── src/
    ├── app.js
    ├── styles.css
    ├── firebase-config.example.js
    └── firebase-config.js   # create this yourself; do not commit secrets
```

## Setup

### A. Create Firebase project

1. Open https://console.firebase.google.com/ and create a project.
2. Add a Web App to the project and copy its Firebase configuration.
3. In **Build → Authentication → Sign-in method**, enable **Anonymous**.
4. In **Build → Realtime Database**, create a database.
5. Copy the database URL into your Firebase config.
6. In the project, copy `src/firebase-config.example.js` to `src/firebase-config.js`.
7. Replace the placeholder values with your Firebase Web App configuration.

Firebase web config is visible in browser code by design. Database security must come from Firebase Authentication and Security Rules, not from hiding the config.

### B. Configure Realtime Database

For a local prototype only, paste `database.rules.json` into Realtime Database → Rules and publish. These rules are deliberately labelled as prototype rules and are **not sufficiently restrictive for a real campus deployment**. Anyone who can authenticate to this Firebase project can access team paths.

Before inviting real surveyors, implement server-verified team membership and per-team rules. Do not simply change the rules to public read/write.

### C. Test locally

Because browser modules and GPS need a secure context, use a local web server, not `file://`.

With Python installed:

```bash
python -m http.server 8000
```

Open `http://localhost:8000` on your computer. For phone testing, deploy to HTTPS (GitHub Pages) or use an HTTPS development tunnel. A phone's `localhost` points to the phone itself, not your computer.

### D. Publish using GitHub Pages

1. Create a GitHub repository named `biotrack-campus`.
2. Upload `index.html`, `README.md`, `database.rules.json`, and the `src` folder.
3. Create `src/firebase-config.js` from the example and configure it.
4. In repository Settings → Pages, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
5. Open the published `https://<username>.github.io/biotrack-campus/` URL on each Android phone.

Do not commit `firebase-config.js` to a public repository if you have not reviewed your Firebase security configuration. The Firebase web config itself is not a password, but it identifies your project. Keep restrictive security rules.

## Field test

1. Create a team code of at least 6 characters.
2. Open the site on two phones.
3. Both enter the same team code, with different member names.
4. Grant location permission and press **Start tracking**.
5. Walk a short test route outdoors.
6. Confirm both markers appear on both screens.
7. Press **Stop & save**, then export GPX.
8. Import the GPX into QGIS to inspect the route.

Use participant consent, collect locations only during the authorised survey window, and delete test data after testing.
