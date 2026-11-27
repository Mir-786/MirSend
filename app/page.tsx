"use client";

import Link from "next/link";

import { useEffect, useRef, useState } from "react";
import type { DataConnection, Peer } from "peerjs";
import { ArrowDownToLine, ArrowUpFromLine, Check, Copy, File, Link2, LoaderCircle, MonitorSmartphone, ShieldCheck, Unplug, UploadCloud, X, QrCode, Camera, MessageCircle, History, Share2 } from "lucide-react";

const CHUNK_SIZE = 16 * 1024;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeDeviceCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const prettySize = (n: number) => n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;

type IncomingMeta = { kind: "meta"; name: string; size: number; mime: string };
type IncomingChunk = { kind: "chunk"; data: ArrayBuffer };
type IncomingDone = { kind: "done" };
type TextMessage = { kind: "text"; text: string; sentAt: number };
type Message = IncomingMeta | IncomingChunk | IncomingDone | TextMessage;

export default function Home() {
  const [mode, setMode] = useState<"send" | "receive">("send");
  const [file, setFile] = useState<File | null>(null);
  const [peerCode, setPeerCode] = useState("");
  const [myCode, setMyCode] = useState("");
  const [status, setStatus] = useState("Choose a file or create a text-only session");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [messages, setMessages] = useState<TextMessage[]>([]);
  const [history, setHistory] = useState<{ id: number; kind: "file" | "text"; label: string; time: number }[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const chunksRef = useRef<ArrayBuffer[]>([]);
  const metaRef = useRef<IncomingMeta | null>(null);
  const receivedRef = useRef(0);

  useEffect(() => {
    const codeFromUrl = new URLSearchParams(window.location.search).get("code");
    if (codeFromUrl) { setPeerCode(codeFromUrl.toUpperCase()); setMode("receive"); }
    return () => {
      connRef.current?.close();
      peerRef.current?.destroy();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function resetConnection() {
    connRef.current?.close();
    peerRef.current?.destroy();
    connRef.current = null;
    peerRef.current = null;
    setConnected(false);
    setMyCode("");
    setProgress(0);
    setBusy(false);
    setStatus("Disconnected");
  }

  async function startSender() {
    setError("");
    setBusy(true);
    setStatus("Creating your 5-character device code...");
    try {
      const PeerJS = (await import("peerjs")).default;
      const code = makeDeviceCode();
      const peer = new PeerJS(code);
      peerRef.current = peer;
      peer.on("open", (id) => {
        setMyCode(id);
        setStatus("Waiting for the receiver to connect");
        setBusy(false);
      });
      peer.on("connection", (conn) => {
        connRef.current = conn;
        conn.on("open", async () => {
          setConnected(true);
          setStatus(file ? "Connected — sending file" : "Connected — ready to send text");
          setBusy(Boolean(file));
          if (!file) return;
          conn.send({ kind: "meta", name: file.name, size: file.size, mime: file.type } satisfies IncomingMeta);
          const total = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
          for (let i = 0; i < total; i++) {
            if (connRef.current !== conn || !conn.open) throw new Error("Connection closed during transfer.");
            const buffer = await file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).arrayBuffer();
            conn.send({ kind: "chunk", data: buffer } satisfies IncomingChunk);
            setProgress(Math.round(((i + 1) / total) * 100));
            // Yield so the browser can update progress and the data channel can drain.
            if (i % 32 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
          }
          conn.send({ kind: "done" } satisfies IncomingDone);
          setStatus("File sent successfully");
          setHistory((prev) => [{ id: Date.now(), kind: "file", label: file.name, time: Date.now() }, ...prev]);
          setBusy(false);
        });
        conn.on("data", (raw) => {
          const msg = raw as Message;
          if (msg.kind === "text") { setMessages((prev) => [...prev, msg]); setHistory((prev) => [{ id: Date.now(), kind: "text", label: msg.text, time: Date.now() }, ...prev]); }
        });
        conn.on("close", () => {
          setConnected(false);
          if (busy) setStatus("Connection closed");
        });
        conn.on("error", (e) => setError(e.message));
      });
      peer.on("error", (e) => {
        setError(e.message || "Could not create peer connection.");
        setBusy(false);
        setStatus("Connection error");
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start sharing.");
      setBusy(false);
    }
  }

  async function startReceiver() {
    const code = peerCode.trim();
    if (!code) return;
    setError("");
    setBusy(true);
    setStatus("Connecting to sender...");
    try {
      const PeerJS = (await import("peerjs")).default;
      const peer = new PeerJS();
      peerRef.current = peer;
      peer.on("open", () => {
        const conn = peer.connect(code, { reliable: true });
        connRef.current = conn;
        conn.on("open", () => {
          setConnected(true);
          setBusy(false);
          setStatus("Connected — waiting for file");
        });
        conn.on("data", (raw) => {
          const msg = raw as Message;
          if (msg.kind === "meta") {
            metaRef.current = msg;
            chunksRef.current = [];
            receivedRef.current = 0;
            setStatus(`Receiving ${msg.name}`);
          } else if (msg.kind === "chunk") {
            chunksRef.current.push(msg.data);
            receivedRef.current += msg.data.byteLength;
            const size = metaRef.current?.size || 1;
            setProgress(Math.min(100, Math.round((receivedRef.current / size) * 100)));
          } else if (msg.kind === "text") {
            setMessages((prev) => [...prev, msg]);
          } else if (msg.kind === "done") {
            const meta = metaRef.current;
            if (!meta) return;
            const blob = new Blob(chunksRef.current, { type: meta.mime || "application/octet-stream" });
            const objectUrl = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = objectUrl;
            anchor.download = meta.name;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(objectUrl);
            setStatus("Download started — file received");
            setHistory((prev) => [{ id: Date.now(), kind: "file", label: meta.name, time: Date.now() }, ...prev]);
            setProgress(100);
            setConnected(false);
          }
        });
        conn.on("close", () => setConnected(false));
        conn.on("error", (e) => { setError(e.message); setBusy(false); });
      });
      peer.on("error", (e) => {
        setError(e.message || "Could not connect. Check the code and try again.");
        setBusy(false);
        setStatus("Connection failed");
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect.");
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(myCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Copy failed. Select and copy the code manually.");
    }
  }

  async function openScanner() {
    setError("");
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      const Detector = (window as unknown as { BarcodeDetector?: new (options?: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
      if (!Detector) { setError("QR scanning is not supported in this browser. Enter the 5-character code manually."); return; }
      const detector = new Detector({ formats: ["qr_code"] });
      const scan = async () => {
        if (!cameraOpen && !streamRef.current) return;
        if (videoRef.current?.readyState === 4) {
          const codes = await detector.detect(videoRef.current);
          if (codes[0]?.rawValue) {
            let value = codes[0].rawValue.trim();
            try { const parsed = new URL(value); value = parsed.searchParams.get("code") || value; } catch {}
            const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
            if (clean.length === 5) { setPeerCode(clean); closeScanner(); setStatus("QR code scanned. Ready to connect."); return; }
          }
        }
        if (streamRef.current) requestAnimationFrame(() => { void scan(); });
      };
      void scan();
    } catch { setError("Camera permission denied or camera unavailable."); }
  }

  function closeScanner() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  async function copyShareLink() {
    const url = `${window.location.origin}?code=${myCode}`;
    try { await navigator.clipboard.writeText(url); setShareCopied(true); setTimeout(() => setShareCopied(false), 1600); }
    catch { setError("Could not copy link. Please copy it from the browser address bar."); }
  }

  return (
    <main className="min-h-screen px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-600 text-white"><ArrowUpFromLine size={20} /></span> MirSend
          </Link>
          <span className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 sm:flex"><ShieldCheck size={15} className="text-emerald-600" /> Peer-to-peer transfer</span>
        </header>

        <section className="mx-auto mt-14 max-w-2xl text-center sm:mt-20">
          <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-violet-100 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700"><span className="h-1.5 w-1.5 rounded-full bg-violet-600" /> NO CLOUD FILE STORAGE</div>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-950 sm:text-6xl">Connect instantly.<br /><span className="text-violet-600">Share directly.</span></h1>
          <p className="mx-auto mt-5 max-w-lg text-base leading-7 text-slate-500 sm:text-lg">Pair devices with a 5-character code, scan a QR, then send files and text directly over an encrypted peer-to-peer connection.</p>
        </section>

        <section className="mx-auto mt-9 max-w-xl rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_20px_70px_-35px_rgba(35,25,90,0.25)] sm:mt-11 sm:p-8">
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button onClick={() => { resetConnection(); setMode("send"); setError(""); }} className={`flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold ${mode === "send" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500"}`}><ArrowUpFromLine size={17} /> Send</button>
            <button onClick={() => { resetConnection(); setMode("receive"); setError(""); }} className={`flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold ${mode === "receive" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500"}`}><ArrowDownToLine size={17} /> Receive</button>
          </div>

          {mode === "send" ? (
            <>
              {!myCode ? (
                <>
                  <button onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files?.[0] || null); setError(""); }} className="group flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/50 px-5 text-center transition hover:border-violet-400 hover:bg-violet-50">
                    <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-white text-violet-600 shadow-sm"><UploadCloud size={26} /></span>
                    <span className="text-base font-bold text-slate-800">Drop a file here</span>
                    <span className="mt-1 text-sm text-slate-500">or click to browse your device</span>
                    <span className="mt-4 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-500 shadow-sm">Choose file</span>
                  </button>
                  <input ref={fileRef} type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                  {file && <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 p-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-violet-600"><File size={21} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{file.name}</p><p className="text-xs text-slate-500">{prettySize(file.size)}</p></div><button onClick={() => setFile(null)} aria-label="Remove file" className="p-2 text-slate-400"><X size={18} /></button></div>}
                  <button disabled={busy} onClick={startSender} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-violet-700 disabled:bg-slate-300">{busy ? <><LoaderCircle className="animate-spin" size={18} /> Preparing...</> : <><Link2 size={18} /> Create device code</>}</button>
                </>
              ) : (
                <div className="py-3 text-center">
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-violet-50 text-violet-600"><MonitorSmartphone size={27} /></span>
                  <h2 className="mt-4 text-xl font-bold">Share this connection code</h2>
                  <p className="mt-2 text-sm text-slate-500">On the receiving device, open this page and choose Receive.</p>
                  <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="font-mono text-3xl font-extrabold tracking-[0.25em] text-slate-900">{myCode}</p>
                    <div className="mt-4 flex justify-center"><img className="h-40 w-40 rounded-xl border border-slate-200 bg-white p-2" alt="Scan to connect" src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(`${typeof window !== "undefined" ? window.location.origin : ""}?code=${myCode}`)}`} /></div>
                    <button onClick={copyCode} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-bold text-white">{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy code"}</button>
                    <button onClick={copyShareLink} className="mt-3 ml-2 inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-white px-4 py-2.5 text-xs font-bold text-violet-700">{shareCopied ? <Check size={15} /> : <Share2 size={15} />}{shareCopied ? "Link copied" : "Copy connection link"}</button>
                  </div>
                  <div className="mt-5 rounded-xl border border-slate-200 p-3 text-left"><label className="mb-2 block text-xs font-bold text-slate-600">Send a text message</label><div className="flex gap-2"><input value={textDraft} onChange={(e) => setTextDraft(e.target.value)} placeholder="Write a message..." className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400" /><button disabled={!connected || !textDraft.trim()} onClick={() => { const msg: TextMessage = { kind: "text", text: textDraft.trim(), sentAt: Date.now() }; connRef.current?.send(msg); setMessages((prev) => [...prev, msg]); setHistory((prev) => [{ id: Date.now(), kind: "text", label: msg.text, time: Date.now() }, ...prev]); setTextDraft(""); }} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-300">Send</button></div>{messages.length > 0 && <div className="mt-3 space-y-2">{messages.map((m, i) => <div key={i} className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-slate-700">{m.text}</div>)}</div>}</div>
                  <p className="mt-4 text-sm text-slate-500">{status}</p>
                  {connected && <div className="mt-5 text-left"><div className="mb-2 flex justify-between text-xs text-slate-500"><span>Sending {file?.name}</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${progress}%` }} /></div></div>}
                  <button onClick={resetConnection} className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"><Unplug size={16} /> End session</button>
                </div>
              )}
            </>
          ) : (
            <div className="py-2">
              <label className="mb-2 block text-sm font-semibold text-slate-700">Enter 5-character device code</label>
              <input value={peerCode.toUpperCase()} onChange={(e) => setPeerCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))} placeholder="e.g. A7K9P" maxLength={5} disabled={connected || busy} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 font-mono text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
              <button disabled={peerCode.trim().length !== 5 || busy || connected} onClick={startReceiver} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-violet-700 disabled:bg-slate-300">{busy ? <><LoaderCircle className="animate-spin" size={18} /> Connecting...</> : <><ArrowDownToLine size={18} /> Connect and receive</>}</button>
              <button disabled={busy || connected} onClick={openScanner} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-5 py-3.5 text-sm font-bold text-violet-700 hover:bg-violet-100"><Camera size={18} /> Scan QR code</button>
              <p className="mt-4 text-center text-sm text-slate-500">{status}</p>
              {connected && <div className="mt-5 rounded-xl border border-slate-200 p-3 text-left"><p className="mb-2 text-xs font-bold text-slate-600">Messages</p><div className="max-h-40 space-y-2 overflow-auto">{messages.map((m, i) => <div key={i} className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-slate-700">{m.text}</div>)}</div><div className="mt-3 flex gap-2"><input value={textDraft} onChange={(e) => setTextDraft(e.target.value)} placeholder="Write a message..." className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400" /><button disabled={!textDraft.trim()} onClick={() => { const msg: TextMessage = { kind: "text", text: textDraft.trim(), sentAt: Date.now() }; connRef.current?.send(msg); setMessages((prev) => [...prev, msg]); setHistory((prev) => [{ id: Date.now(), kind: "text", label: msg.text, time: Date.now() }, ...prev]); setTextDraft(""); }} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:bg-slate-300">Send</button></div></div>}
              {progress > 0 && <div className="mt-5"><div className="mb-2 flex justify-between text-xs text-slate-500"><span>Receiving file</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{ width: `${progress}%` }} /></div></div>}
              {connected && <button onClick={resetConnection} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600"><Unplug size={16} /> Disconnect</button>}
            </div>
          )}
          {cameraOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4"><div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"><div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-slate-900">Scan partner QR code</h3><button onClick={closeScanner} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button></div><video ref={videoRef} autoPlay playsInline muted className="aspect-square w-full rounded-2xl bg-slate-950 object-cover"/><p className="mt-3 text-center text-sm text-slate-500">Point your camera at the other device&apos;s QR code.</p><button onClick={closeScanner} className="mt-4 w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-700">Close scanner</button></div></div>}
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</p>}
        </section>

        <div className="mx-auto mt-8 flex max-w-xl flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-slate-400">
          <span className="flex items-center gap-1.5"><ShieldCheck size={14} /> No cloud file storage</span>
          <span className="flex items-center gap-1.5"><MonitorSmartphone size={14} /> Device to device</span>
          <span className="flex items-center gap-1.5"><File size={14} /> Any file type</span>
        </div>
        <p className="mx-auto mt-5 max-w-xl text-center text-xs leading-5 text-slate-400">A public PeerJS signaling service helps devices find each other. File data is sent over a WebRTC peer connection and is not uploaded to this website. Both devices must stay online during transfer.</p>
        <section className="mx-auto mt-12 max-w-5xl">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">MirSend workspace</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">Your transfer activity</h2><p className="mt-1 text-sm text-slate-500">A quick overview of files and text shared in this session.</p></div><button onClick={() => setHistory([])} disabled={history.length === 0} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Clear history</button></div>
          <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between text-sm text-slate-500"><span>Files</span><File size={18} className="text-violet-600" /></div><p className="mt-2 text-3xl font-extrabold text-slate-900">{history.filter((item) => item.kind === "file").length}</p><p className="mt-1 text-xs text-slate-400">File transfers recorded</p></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between text-sm text-slate-500"><span>Text messages</span><MessageCircle size={18} className="text-violet-600" /></div><p className="mt-2 text-3xl font-extrabold text-slate-900">{history.filter((item) => item.kind === "text").length}</p><p className="mt-1 text-xs text-slate-400">Messages sent</p></div><div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between text-sm text-slate-500"><span>Connection</span><ShieldCheck size={18} className="text-emerald-600" /></div><p className="mt-2 text-xl font-extrabold text-slate-900">{connected ? "Connected" : "Ready to pair"}</p><p className="mt-1 text-xs text-slate-400">{connected ? "Peer-to-peer session active" : "Waiting for a device"}</p></div></div>
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4"><History size={17} className="text-violet-600"/><h3 className="text-sm font-bold text-slate-800">Recent activity</h3><span className="ml-auto text-xs text-slate-400">This session only</span></div>{history.length === 0 ? <div className="px-5 py-9 text-center"><span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-slate-50 text-slate-400"><History size={20}/></span><p className="mt-3 text-sm font-semibold text-slate-600">No activity yet</p><p className="mt-1 text-xs text-slate-400">Your sent files and text messages will appear here.</p></div> : <div className="divide-y divide-slate-100">{history.slice(0, 8).map((item) => <div key={item.id} className="flex items-center gap-3 px-5 py-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600">{item.kind === "file" ? <File size={17}/> : <MessageCircle size={17}/>}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-700">{item.label}</p><p className="text-xs text-slate-400">{item.kind === "file" ? "File transfer" : "Text message"}</p></div><time className="text-xs text-slate-400">{new Date(item.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div>)}</div>}</div>
        </section>
        <section className="mx-auto mt-12 max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8"><div className="text-center"><p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">How it works</p><h2 className="mt-2 text-2xl font-extrabold text-slate-900">Connect in three simple ways</h2><p className="mt-2 text-sm text-slate-500">Use whichever pairing method is easiest for both devices.</p></div><div className="mt-7 grid gap-5 md:grid-cols-3"><div className="rounded-2xl bg-slate-50 p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700"><Link2 size={19}/></span><h3 className="mt-4 font-bold text-slate-800">1. Enter device code</h3><p className="mt-2 text-sm leading-6 text-slate-500">Share your unique 5-character code and enter it on the other device to pair.</p></div><div className="rounded-2xl bg-slate-50 p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700"><QrCode size={19}/></span><h3 className="mt-4 font-bold text-slate-800">2. Scan QR code</h3><p className="mt-2 text-sm leading-6 text-slate-500">Display your connection QR and scan it with the other device camera.</p></div><div className="rounded-2xl bg-slate-50 p-5"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700"><Share2 size={19}/></span><h3 className="mt-4 font-bold text-slate-800">3. Share a link</h3><p className="mt-2 text-sm leading-6 text-slate-500">Copy the direct connection link and send it through your preferred chat app.</p></div></div></section>
        <footer className="mt-16 text-center text-xs text-slate-400">MirSend · Secure encrypted direct data transfer</footer>
      </div>
    </main>
  );
}
