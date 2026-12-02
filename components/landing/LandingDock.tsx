"use client";

import { useEffect, useState } from "react";

/**
 * Phones and tablets: the header has no room for "Set up your society", so once the
 * hero's own buttons scroll away a small dock keeps it in reach. It steps aside while
 * the tour, request form or footer is on screen.
 */
export function LandingDock() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("lx-hero-cta");
    const targets = [document.querySelector<HTMLElement>(".lx-scene"), document.getElementById("request"), document.querySelector("footer")].filter(
      (el): el is HTMLElement => el !== null,
    );
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<Element, boolean>();
    const update = () => {
      const heroVisible = seen.get(hero) ?? true;
      const blocked = targets.some((t) => seen.get(t));
      setShow(!heroVisible && !blocked);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e.isIntersecting);
        update();
      },
      { rootMargin: "0px" },
    );
    io.observe(hero);
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, []);

  return (
    <div className="lx-dock" data-show={show ? "" : undefined} inert={!show}>
      <a href="#request" className="btn btn-primary lx-dock__btn">
        Set up your society
      </a>
    </div>
  );
}
