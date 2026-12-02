"use client";

import { useEffect, useState } from "react";

type Mode = "system" | "light" | "dark";

/**
 * Dark mode follows the device by default (the tokens are defined under
 * prefers-color-scheme); this only exists for people who want to override it.
 * Stored per browser, never on the server.
 */
export default function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("jodo-theme");
      if (saved === "light" || saved === "dark") setMode(saved);
    } catch {
      /* private window */
    }
  }, []);

  function changeTheme(mode: Mode) {
    setMode(mode);
    const root = document.documentElement;
    if (mode === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", mode);
    try {
      localStorage.setItem("jodo-theme", mode);
    } catch {
      /* private window */
    }
  }

  return (
    <div className="flex gap-1.5" role="group" aria-label="Theme">
      {(["system", "light", "dark"] as Mode[]).map((m) => (
        <button
          key={m}
          onClick={() => changeTheme(m)}
          aria-pressed={mode === m}
          className={`pill min-h-11 capitalize ${mode === m ? "bg-brand-600 text-white" : "bg-canvas-alt text-ink-700"}`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}
