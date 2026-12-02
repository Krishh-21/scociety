"use client";

import { useEffect } from "react";

const DEVICE_BINDING = "jodo-gate-alert-binding";
let player: HTMLAudioElement | null = null;

export function setGateChimeBinding(binding: string | null) {
  try {
    if (binding) localStorage.setItem(DEVICE_BINDING, binding);
    else localStorage.removeItem(DEVICE_BINDING);
  } catch { /* The OS can still play the notification sound. */ }
}

function chime() {
  player ??= new Audio("/sounds/jodo-gate.wav");
  player.currentTime = 0;
  return player;
}

export function previewGateChime() {
  return chime().play();
}

export function GateChimeListener() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = async (event: MessageEvent) => {
      if (event.data?.type !== "jodo-gate-chime" || !event.ports[0]) return;
      const port = event.ports[0];
      const deadline = Number(event.data.deadline);
      let played = false;
      try {
        if (event.origin !== location.origin || !(event.source instanceof ServiceWorker) ||
            new URL(event.source.scriptURL).pathname !== "/gate-alerts-sw.js" ||
            document.visibilityState !== "visible" || !document.hasFocus() || !Number.isFinite(deadline) ||
            deadline <= Date.now() || deadline > Date.now() + 2000 ||
            localStorage.getItem(DEVICE_BINDING) !== event.data.binding) return;
        const sound = chime();
        const timeout = window.setTimeout(() => sound.pause(), Math.max(0, deadline - Date.now() - 80));
        try { await sound.play(); played = true; }
        finally { window.clearTimeout(timeout); }
      } catch { /* Permission, audio focus and autoplay settings are device-controlled. */ }
      finally { port.postMessage({ played }); port.close(); }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  return null;
}
