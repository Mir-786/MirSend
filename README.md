# MirSend

MirSend is a browser-based peer-to-peer file and text sharing app built with Next.js 15, React, PeerJS and WebRTC.

## Features
- Five-character device code pairing
- QR code and camera scanner pairing
- Shareable connection link
- Peer-to-peer file transfer with progress
- Two-way text messaging
- Session activity counters and recent history
- Responsive mobile and desktop layout

## Run locally
```bash
npm install
npm run dev
```

## Deploy
Import this project into Vercel. Set Root Directory to the folder containing `package.json`. Build command: `npm run build`.

PeerJS public signaling is used for connection discovery. File and message data are sent through WebRTC; files are not uploaded to cloud storage. Both devices must remain online during transfers.
