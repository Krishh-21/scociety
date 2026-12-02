"use client";

import { useEffect, useRef, useState } from "react";
import { previewGateChime, setGateChimeBinding } from "@/components/GateChime";

const URL_PATH = "/api/gate-alerts/subscription";
const WORKER = "/gate-alerts-sw.js";
type Status = "checking" | "unsupported" | "unconfigured" | "blocked" | "off" | "on" | "error";
type Device = { status: Status; publicKey?: string };

function supportsAlerts() {
  return window.isSecureContext && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
}

async function endpoint(method: "GET" | "POST" | "DELETE", data?: unknown) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    return await fetch(URL_PATH, { method, credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal,
      ...(data === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }) });
  } finally { window.clearTimeout(timeout); }
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const worker = reg?.active ?? reg?.waiting ?? reg?.installing;
  return worker && new URL(worker.scriptURL).pathname === WORKER ? reg : undefined;
}

function publicKeyBytes(key: string) {
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

function keyMatches(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((value, i) => value === key[i]);
}

async function clearNotices(reg: ServiceWorkerRegistration, current = () => true) {
  for (const item of await reg.getNotifications()) {
    if (current() && item.tag.startsWith("jodo-gate-")) item.close();
  }
}

async function inspect(current: () => boolean): Promise<Device> {
  if (!supportsAlerts()) return { status: "unsupported" };
  if (Notification.permission === "denied") return { status: "blocked" };
  const response = await endpoint("GET");
  if (!response.ok) throw new Error();
  const { publicKey } = await response.json();
  if (typeof publicKey !== "string" || !publicKey) return { status: "unconfigured" };
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  let binding: string | null = null;
  if (sub && Notification.permission === "granted" && keyMatches(sub, publicKeyBytes(publicKey))) {
    const check = await endpoint("POST", { check: true, subscription: sub.toJSON() });
    if (!check.ok) throw new Error();
    const result = await check.json();
    if (typeof result.binding === "string") binding = result.binding;
  }
  if (current()) {
    setGateChimeBinding(binding);
    if (!binding && reg) await clearNotices(reg, current);
  }
  return { publicKey, status: binding ? "on" : "off" };
}

async function enable(publicKey: string) {
  // Request permission directly inside the user's click, before registering a worker.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  await navigator.serviceWorker.register(WORKER, { scope: "/", updateViaCache: "none" });
  const reg = await navigator.serviceWorker.ready;
  const key = publicKeyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !keyMatches(sub, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const response = await endpoint("POST", { subscription: sub.toJSON() });
    if (response.ok) {
      const { binding } = await response.json();
      if (typeof binding !== "string" || !binding) throw new Error();
      setGateChimeBinding(binding);
      return "on";
    }
    if (response.status !== 409 || attempt !== 0) throw new Error();
    // An old login can own this browser endpoint. Rotate it before pairing the new flat.
    await sub.unsubscribe();
    await clearNotices(reg);
    sub = null;
  }
  throw new Error();
}

async function disable() {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    // Either operation can cut off delivery; do both even if the network is unavailable.
    const [server, device] = await Promise.allSettled([endpoint("DELETE", { endpoint: sub.endpoint }), sub.unsubscribe()]);
    if (!(server.status === "fulfilled" && server.value.ok) && !(device.status === "fulfilled" && device.value)) throw new Error();
  }
  setGateChimeBinding(null);
  if (reg) await clearNotices(reg);
}

const DETAILS: Record<Status, string> = {
  checking: "Checking this device…",
  unsupported: "This browser supports in-app gate requests only. On Android, open JODO in Chrome to enable phone alerts.",
  unconfigured: "Phone alerts haven’t been set up for this site. You can answer visitors from Home.",
  blocked: "Notifications are blocked for JODO. Allow them in your browser’s site settings, then return here.",
  off: "Turn on alerts to see who’s at the gate and answer from your phone.",
  on: "When your guard logs a visitor, expand the alert to approve or deny entry.",
  error: "Couldn’t check this device. Your gate requests are still available on Home.",
};

export function GateSignOutButton({ label }: { label: string }) {
  return <button type="submit" className="btn btn-quiet w-full" onClick={() => {
    setGateChimeBinding(null);
    if ("serviceWorker" in navigator) navigator.serviceWorker.controller?.postMessage({ type: "jodo-gate-signout" });
  }}>{label}</button>;
}

export default function GateAlerts() {
  const [device, setDevice] = useState<Device>({ status: "checking" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const changing = useRef(false);
  useEffect(() => {
    const check = async () => {
      if (changing.current || document.hidden) return;
      const id = ++generation.current;
      try {
        const next = await inspect(() => id === generation.current);
        if (id === generation.current) setDevice(next);
      } catch {
        if (id === generation.current) setDevice({ status: "error" });
      }
    };
    void check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      generation.current++;
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [revision]);

  async function toggle() {
    if (changing.current || !device.publicKey) return;
    changing.current = true;
    generation.current++;
    setBusy(true);
    setNote("");
    try {
      if (device.status === "on") {
        await disable();
        setDevice({ ...device, status: "off" });
      } else {
        const status = await enable(device.publicKey);
        setDevice({ ...device, status });
        if (status === "off") setNote("Choose Allow in the permission prompt to turn on gate alerts.");
      }
    } catch {
      setNote("The change couldn’t be confirmed. Check your connection and try again.");
      setRevision((r) => r + 1);
    } finally { changing.current = false; setBusy(false); }
  }

  return (
    <section id="gate-alerts" aria-labelledby="gate-alerts-title" className="jd-panel scroll-mt-20">
      <div className="flex items-center justify-between gap-3">
        <h2 id="gate-alerts-title" className="jd-panel__title">Gate alerts<span className="sr-only"> on this device</span></h2>
        {(device.status === "on" || device.status === "off") && (
          <button type="button" role="switch" aria-checked={device.status === "on"}
            aria-labelledby="gate-alerts-title" aria-describedby="gate-device-state"
            className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-ink-700"
            aria-busy={busy} disabled={busy} onClick={toggle}>
            <span>{device.status === "on" ? "On" : "Off"}</span>
            <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full border-2 px-0.5 ${device.status === "on"
              ? "justify-end border-brand-600 bg-brand-600" : "justify-start border-ink-500 bg-surface"}`}>
              <span className={`block size-4 rounded-full ${device.status === "on" ? "bg-white" : "bg-ink-500"}`} />
            </span>
          </button>
        )}
      </div>
      <p id="gate-device-state" className="text-sm leading-relaxed text-ink-700" role="status">
        {busy ? "Updating gate alerts…" : DETAILS[device.status]}
      </p>
      {device.status === "error" && (
        <button type="button" className="btn btn-quiet" onClick={() => setRevision((r) => r + 1)}>Check again</button>
      )}
      {["unsupported", "unconfigured", "blocked"].includes(device.status) && (
        <a href="/society/visitors" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-brand-700 underline underline-offset-4">Open visitor log</a>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <div>
          <p className="text-xs text-ink-500">Alert sound</p>
          <p className="text-sm font-semibold">JODO Gate</p>
        </div>
        <button type="button" aria-label="Preview JODO Gate chime"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-brand-700 hover:bg-canvas-alt"
          onClick={() => { setNote(""); void previewGateChime().catch(() => setNote("Check your media volume, or save the chime to play it on your phone.")); }}>
          <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M4 2.5v11L13 8z" /></svg>
          Preview
        </button>
      </div>
      <details>
        <summary className="min-h-11 cursor-pointer content-center rounded-sm text-sm text-ink-700">Use this sound on Android</summary>
        <p className="text-sm leading-relaxed text-ink-700">If you hear your browser’s usual tone, save JODO Gate and choose it in your browser’s Android notification settings.</p>
        <a href="/sounds/jodo-gate.wav" download="JODO Gate.wav"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4">Save chime</a>
      </details>
      {note && <p role="status" className="text-sm text-ink-700">{note}</p>}
    </section>
  );
}
