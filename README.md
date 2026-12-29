# FREEFIRE BANGLADESH

An original, browser-playable 3D battle-royale game set on a Bangladesh-inspired island. The project is installable as a landscape Android PWA and includes keyboard, mouse, and touch controls.

## Run the game

```sh
npm install
npm start
```

Open `http://localhost:8787`. The Node server serves the game and accepts WebSocket matches on the same port. More than one browser/device can join the same 50-survivor room; the game server owns movement limits, weapon cooldowns, hits, NPC state, health, and survivor counts. The first open match slot is used by a connected player; remaining slots are server-simulated Delta NPCs. To play from an Android device on the same Wi-Fi, open `http://<computer-LAN-IP>:8787` (configure firewall access as needed) and use the browser's **Add to Home screen** action.

No server configured? Open the static page and use **practice** mode against local NPCs. Practice is not a live online match. The interface indicates whether the match server is connected. Internet loss displays a warning and pauses play.

## Controls

- **WASD / arrow keys** move; **Shift** run; **Space** jump; **E** mount/leave the Delta bike.
- **Mouse** aims; **left click** fires; **R** reloads.
- On touch screens, use the on-screen joystick, jump, fire, and vehicle controls.
- Use the **বাংলা / English** switch for the lobby's language selection.

## Project contents

- `index.html`, `styles.css`, `game.js`: original lobby, procedural Three.js island, mobile HUD, local practice loop, and WebSocket client.
- `server.mjs`: small Node HTTP + WebSocket match server.
- `manifest.webmanifest`, `icon.svg`: Android-installable web app metadata and original icon.

## Deployment and security notes

This is a playable game build and multiplayer server starter, not a production-operated service. The included server has no external identity provider, account persistence, friends service, matchmaking regions, TLS termination, or mature anti-cheat. It performs basic server-side movement bounds/rate checks and server-owned fire cooldown and hit resolution; do not treat these as sufficient security for a public competitive release. Deploy behind HTTPS/WSS, add authenticated accounts, durable profiles, moderation/reporting, abuse controls, load testing, telemetry, and regional match allocation before accepting public users. The web build can be wrapped in a native Android shell if Play Store packaging is required.
