# Droply — Peer-to-peer file transfer

A storage-free file-sharing app built with Next.js, PeerJS, and WebRTC.

## How it works

1. The sender optionally chooses a file, then creates a unique 5-character device code (or starts a text-only session).
2. The receiver enters the 5-character code or scans the QR code.
3. The browsers establish a WebRTC data connection.
4. The file is transferred in chunks directly between browsers.
5. The receiver's browser creates a local download. Text messages can also be exchanged over the same connection.

No file is uploaded to Vercel Blob, S3, a database, or this app's server.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000 in two browsers/devices.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. Import the repository at https://vercel.com/new.
3. Deploy with the default Next.js settings.

No storage integration, database, or environment variables are required.

## Network/signaling note

PeerJS's public signaling service is used to exchange connection information. It does not relay/store the file as a cloud drive. Actual file transfer uses WebRTC data channels. Some restrictive networks/firewalls may prevent a direct peer connection; a TURN relay would be needed for those cases and may involve a third-party relay service.

## Limitations

- Both devices must be online at the same time.
- Keep the page open until the transfer completes.
- The receiver temporarily holds received chunks in browser memory before creating the download, so very large files may use substantial RAM.
- There is no account system, file history, link-based download, expiry service, or offline delivery.
- The 5-character connection code is a temporary identifier, not a password. Share it only with the intended recipient. QR codes encode the current page URL and device code.
