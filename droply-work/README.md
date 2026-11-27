# Droply — Xfero-inspired peer-to-peer sharing

A responsive Next.js application inspired by the public Xfero workflow.

## Features
- 5-character device code pairing (PeerJS peer ID)
- QR code display for the connection URL
- Camera QR scanning on browsers that expose the native `BarcodeDetector` API (for example, supported Chromium browsers)
- Copyable direct connection link
- Browser-to-browser WebRTC data channel for file and text transfer
- Transfer progress indicator and connection status
- No application file storage: file payloads travel through the WebRTC data channel

## Run locally
```bash
npm install
npm run dev
```

## Deploy to Vercel
Import this project into Vercel. Framework: Next.js. Build command: `npm run build`.

## Notes
- PeerJS public signaling is used to exchange connection details. Signaling does not carry the file payload, but the public PeerJS service is a third-party dependency.
- Both devices must be online and keep the page open during transfer.
- QR camera scanning requires HTTPS (Vercel provides HTTPS) and camera permission. If `BarcodeDetector` is unavailable, enter the code manually.
- The 5-character code is randomly generated and registered as a PeerJS ID. It is not a globally reserved identifier; collisions are possible, though uncommon. For production scale, use a dedicated signaling/room service with collision checks and rate limits.
- This project is an independent implementation inspired by the workflow of Xfero, not its source code or branding.
