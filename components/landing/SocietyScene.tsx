"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BRAND_HI } from "./brand";
import { tourStops, type StoryKey } from "./society-tour";

const u = (n: number) => `calc(var(--u) * ${n})`;

/* -------------------------------------------------------------- geometry */

/*
 * Scene units: the courtyard is 100 × 88 (x to the right, y towards the camera), heights go up
 * in z. The camera is fixed and orthographic (see .lx-stage in landing.css), so the whole model,
 * rooftops and base included, always fits the stage; picking a story only lights up a place.
 */

type Side = "top" | "front" | "right" | "back" | "left";

type BoxProps = {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  z?: number;
  className?: string;
  front?: ReactNode;
  right?: ReactNode;
  top?: ReactNode;
  style?: CSSProperties;
};

/** Where each face sits, relative to the box's footprint at (0, 0, 0). Every face points outward. */
function faceTransform(side: Side, w: number, d: number, h: number) {
  switch (side) {
    case "top":
      return `translateZ(${u(h)})`;
    case "front": // +y, towards the camera
      return `translate3d(0, ${u(d)}, ${u(h)}) rotateX(-90deg)`;
    case "right": // +x
      return `translate3d(${u(w)}, ${u(d)}, ${u(h)}) rotateZ(-90deg) rotateX(-90deg)`;
    case "back": // -y
      return `translate3d(${u(w)}, 0, ${u(h)}) rotateZ(180deg) rotateX(-90deg)`;
    case "left": // -x
      return `translate3d(0, 0, ${u(h)}) rotateZ(90deg) rotateX(-90deg)`;
  }
}

/** A closed solid: top and all four walls, so it reads as solid from any angle the tilt allows. */
function Box({ x, y, w, d, h, z = 0, className = "", front, right, top, style }: BoxProps) {
  const face = (side: Side, fw: number, fh: number, children?: ReactNode) => (
    <div
      className={`lx-face lx-face--${side}`}
      style={{ width: u(fw), height: u(fh), transform: faceTransform(side, w, d, h) }}
    >
      {children}
    </div>
  );
  return (
    <div
      className={`lx-box ${className}`}
      style={{ left: u(x), top: u(y), width: u(w), height: u(d), transform: `translateZ(${u(z)})`, ...style }}
    >
      {face("back", w, h)}
      {face("left", d, h)}
      {face("top", w, d, top)}
      {face("front", w, h, front)}
      {face("right", d, h, right)}
    </div>
  );
}

/** A flat cut-out standing upright on the courtyard, turned to face the camera. */
function Billboard({
  x,
  y,
  z = 0,
  w,
  h,
  className = "",
  children,
}: {
  x: number;
  y: number;
  z?: number;
  w: number;
  h: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`lx-bb ${className}`}
      style={{
        width: u(w),
        height: u(h),
        left: u(x - w / 2),
        top: u(y - h),
        ["--bz" as string]: u(z),
      }}
    >
      {children}
    </div>
  );
}

/** Ground decals: lawns, paths, courts, shadows. */
function Patch({
  x,
  y,
  w,
  d,
  className,
  style,
  on,
}: {
  x: number;
  y: number;
  w: number;
  d: number;
  className: string;
  style?: CSSProperties;
  on?: boolean;
}) {
  return (
    <div
      className={`lx-patch ${className}`}
      data-on={on ? "" : undefined}
      style={{ left: u(x), top: u(y), width: u(w), height: u(d), ...style }}
    />
  );
}

/** Deterministic "random": the same windows are lit on the server and in every browser. */
function lit(seed: number, r: number, c: number) {
  const n = (Math.imul(seed + 1, 2654435761) ^ Math.imul(r + 7, 40503) ^ Math.imul(c + 3, 9973)) >>> 0;
  return n % 100 < 46;
}

const FLOOR = 3;

function Facade({ cols, rows, seed, flatCol }: { cols: number; rows: number; seed: number; flatCol?: number }) {
  const cells: ReactNode[] = [];
  let order = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const on = lit(seed, r, c);
      const isFlat = flatCol !== undefined && r === 0 && c === flatCol;
      cells.push(
        <span
          key={`${r}-${c}`}
          data-lit={on || isFlat ? "" : undefined}
          data-flat={isFlat ? "" : undefined}
          style={on ? ({ "--i": order++ } as CSSProperties) : undefined}
        />,
      );
    }
  }
  return (
    <div className="lx-facade">
      <div className="lx-facade__grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
        {cells}
      </div>
      <div className="lx-stilt" style={{ height: u(FLOOR) }} />
    </div>
  );
}

type TowerSpec = { name: string; x: number; y: number; w: number; d: number; floors: number; seed: number; flatCol?: number };

const towerTop = (t: { floors: number }) => (t.floors + 1) * FLOOR;

/** A residential tower on stilts: lit windows, rooftop water tanks and the lift machine room. */
function Tower({ name, x, y, w, d, floors, seed, flatCol }: TowerSpec) {
  const h = towerTop({ floors });
  const cols = Math.round(w / 3.6);
  const sideCols = Math.max(2, Math.round(d / 3.6));
  return (
    <>
      <Patch x={x + 1} y={y + 1} w={w + 4} d={d + 4} className="lx-shadow" />
      <Box
        x={x}
        y={y}
        w={w}
        d={d}
        h={h}
        className="lx-tower"
        front={<Facade cols={cols} rows={floors} seed={seed} flatCol={flatCol} />}
        right={<Facade cols={sideCols} rows={floors} seed={seed + 11} />}
        top={<span className="lx-roof-letter">{name}</span>}
      />
      {/* parapet, then the black Sintex tanks every Indian society has, and the lift room */}
      <Box x={x} y={y} w={w} d={0.6} h={0.9} z={h} className="lx-parapet" />
      <Box x={x} y={y + 0.6} w={0.6} d={d - 0.6} h={0.9} z={h} className="lx-parapet" />
      <Box x={x + 1.6} y={y + 1.6} w={3.4} d={3.4} h={2.4} z={h} className="lx-tank" />
      <Box x={x + 5.6} y={y + 1.6} w={3.4} d={3.4} h={2.4} z={h} className="lx-tank" />
      <Box x={x + w - 7.5} y={y + d - 6.5} w={5.5} d={4.5} h={3} z={h} className="lx-liftroom" />
      {/* entrance canopy over the stilt lobby */}
      <Box x={x + w / 2 - 2.5} y={y + d} w={5} d={2.2} h={0.5} z={FLOOR - 0.4} className="lx-canopy" />
    </>
  );
}

function Tree({ x, y, z = 0, kind = "neem", s = 1 }: { x: number; y: number; z?: number; kind?: "neem" | "gulmohar" | "palm"; s?: number }) {
  return (
    <>
      {z === 0 && <Patch x={x - 3 * s} y={y - 1.5 * s} w={6 * s} d={3 * s} className="lx-shadow lx-shadow--soft" />}
      <Billboard x={x} y={y} z={z} w={9 * s} h={12 * s} className={`lx-tree lx-tree--${kind}`}>
        <TreeArt kind={kind} />
      </Billboard>
    </>
  );
}

function TreeArt({ kind }: { kind: "neem" | "gulmohar" | "palm" }) {
  if (kind === "palm") {
    return (
      <svg viewBox="0 0 40 52" preserveAspectRatio="xMidYMax meet">
        <path d="M21 52c0-14-1-26 1-36" stroke="var(--lx-trunk)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <g fill="var(--lx-leaf-2)">
          <path d="M22 16c-6-4-13-4-19 1 7-1 12 0 19 1Z" />
          <path d="M22 16c6-5 12-5 17-1-6 0-11 1-17 3Z" />
          <path d="M22 15c-2-6-7-10-13-11 5 3 9 7 12 12Z" />
          <path d="M22 15c3-6 8-9 14-9-5 3-9 6-13 11Z" />
          <path d="M22 17c-4 2-7 7-8 12 3-5 6-8 9-10Z" />
          <path d="M22 17c4 2 7 6 8 11-3-4-6-7-9-9Z" />
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 52" preserveAspectRatio="xMidYMax meet">
      <path d="M20 52V30M20 38l-5-5M20 35l6-6" stroke="var(--lx-trunk)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <g fill="var(--lx-leaf-1)">
        <circle cx="13" cy="22" r="9" />
        <circle cx="27" cy="21" r="10" />
      </g>
      <g fill="var(--lx-leaf-2)">
        <circle cx="20" cy="14" r="10" />
        <circle cx="11" cy="27" r="6" />
        <circle cx="30" cy="28" r="6" />
      </g>
      {kind === "gulmohar" && (
        <g fill="var(--lx-bloom)">
          <circle cx="15" cy="11" r="2.2" />
          <circle cx="24" cy="9" r="2" />
          <circle cx="29" cy="17" r="2.4" />
          <circle cx="10" cy="19" r="2" />
          <circle cx="20" cy="20" r="2.2" />
          <circle cx="33" cy="25" r="1.8" />
          <circle cx="8" cy="27" r="1.6" />
        </g>
      )}
    </svg>
  );
}

function Lamp({ x, y }: { x: number; y: number }) {
  return (
    <>
      <Patch x={x - 6} y={y - 6} w={12} d={12} className="lx-pool" />
      <Box x={x - 0.3} y={y - 0.3} w={0.6} d={0.6} h={8} className="lx-post" />
      <Billboard x={x} y={y} z={7} w={3.6} h={3.6} className="lx-lamp">
        <span />
      </Billboard>
    </>
  );
}

function Person({ kind }: { kind: "visitor" | "guard" | "resident" | "fixer" }) {
  const body = { guard: "var(--lx-guard)", visitor: "var(--lx-visitor)", resident: "var(--lx-resident)", fixer: "var(--lx-fixer)" }[kind];
  return (
    <svg viewBox="0 0 20 40" preserveAspectRatio="xMidYMax meet">
      <circle cx="10" cy="7" r="4" fill="var(--lx-skin)" />
      {kind === "guard" || kind === "fixer" ? (
        <path d="M5.5 5.5h9l-1-3h-7Z" fill={kind === "guard" ? "var(--lx-guard-cap)" : "var(--lx-gate)"} />
      ) : (
        <path d="M6 5c0-3 8-3 8 0Z" fill="var(--lx-hair)" />
      )}
      <path d="M4 14c0-2 2-3 6-3s6 1 6 3v12H4Z" fill={body} />
      <path d="M5 26h4v13H5ZM11 26h4v13h-4Z" fill="var(--lx-legs)" />
      {kind === "visitor" && <rect x="11" y="16" width="8" height="7" rx="1" fill="var(--lx-parcel)" />}
      {kind === "fixer" && <rect x="12" y="20" width="7" height="5" rx="1" fill="var(--lx-help)" />}
      {kind === "resident" && <rect x="12.5" y="14" width="4" height="6" rx="0.8" fill="var(--lx-phone)" />}
    </svg>
  );
}

/* ---------------------------------------------------------- places */

/** The decorative "you are here" for the selected place: a glowing ground ring and a floating pin. */
function Spot({
  k,
  on,
  x,
  y,
  w,
  d,
  pin,
}: {
  k: StoryKey;
  on: boolean;
  x: number;
  y: number;
  w: number;
  d: number;
  pin: { x: number; y: number; z: number };
}) {
  return (
    <>
      <Patch x={x} y={y} w={w} d={d} className="lx-spot" on={on} style={{ ["--k" as string]: `var(--t-${k})` }} />
      <Billboard x={pin.x} y={pin.y} z={pin.z} w={5} h={7.5} className="lx-marker">
        <span data-on={on ? "" : undefined} style={{ ["--k" as string]: `var(--t-${k})` }}>
          <svg viewBox="0 0 20 30">
            <path d="M10 29C10 29 1.5 18.5 1.5 10.5a8.5 8.5 0 0 1 17 0C18.5 18.5 10 29 10 29Z" fill="var(--k)" />
            <circle cx="10" cy="10.5" r="3.6" fill="#fff" />
          </svg>
        </span>
      </Billboard>
    </>
  );
}

/** Committee office: one storey, windows, a door to the courtyard and a pennant on a pole. */
function Office() {
  return (
    <>
      <Patch x={4} y={27} w={18} d={18} className="lx-shadow" />
      <Box x={3} y={26} w={15} d={14} h={7} className="lx-office" front={<span className="lx-wins lx-wins--3" />} right={<span className="lx-office__door" />} />
      <Box x={2.6} y={25.6} w={15.8} d={14.8} h={0.7} z={7} className="lx-office-cornice" />
      <Box x={7} y={30} w={6} d={5} h={1.6} z={7.7} className="lx-office-roofbox" />
      <Box x={19.6} y={27.6} w={0.5} d={0.5} h={12} className="lx-post" />
      <Billboard x={21.6} y={28} z={8.6} w={4} h={3} className="lx-pennant">
        <svg viewBox="0 0 20 15" preserveAspectRatio="none">
          <path d="M0 0h20L14 7.5 20 15H0Z" fill="var(--t-office)" />
        </svg>
      </Billboard>
    </>
  );
}

/** Accounts counter beside the office: a lit pay window with a grille and a ₹ board. */
function Accounts() {
  return (
    <>
      <Box x={3} y={44} w={13} d={10} h={5} className="lx-accounts" front={<span className="lx-wins lx-wins--2" />} right={<span className="lx-counter" />} />
      <Box x={2.6} y={43.6} w={13.8} d={10.8} h={0.6} z={5} className="lx-office-cornice" />
      <Box x={16} y={47.5} w={2} d={4} h={1.2} className="lx-counter-ledge" />
      <Billboard x={9.5} y={49} z={5.6} w={4} h={3} className="lx-rupee">
        <span>₹</span>
      </Billboard>
    </>
  );
}

/** Maintenance block: pump room with a shutter, overhead water tank on legs, the DG set. */
function Maintenance() {
  return (
    <>
      <Patch x={75} y={6} w={22} d={20} className="lx-shadow lx-shadow--soft" />
      <Box x={75} y={5} w={12} d={9} h={5} className="lx-utility" front={<span className="lx-shutter" />} right={<span className="lx-vent" />} />
      <Box x={74.6} y={4.6} w={12.8} d={9.8} h={0.5} z={5} className="lx-office-cornice" />
      {/* overhead tank on four legs */}
      {[
        [89.5, 5.5],
        [95, 5.5],
        [89.5, 11],
        [95, 11],
      ].map(([lx, ly]) => (
        <Box key={`${lx}-${ly}`} x={lx} y={ly} w={0.6} d={0.6} h={8} className="lx-post" />
      ))}
      <Box x={89} y={5} w={7} d={7} h={0.5} z={8} className="lx-slab" />
      <Box x={89.6} y={5.6} w={5.8} d={5.8} h={3.6} z={8.5} className="lx-ohtank" />
      {/* generator set with its exhaust */}
      <Box x={76} y={17} w={8} d={4} h={2.8} className="lx-dg" front={<span className="lx-vent" />} right={<span className="lx-vent" />} />
      <Box x={82.6} y={17.6} w={0.6} d={0.6} h={5.5} className="lx-post" />
      <Billboard x={87} y={20} w={2.6} h={5.2} className="lx-person">
        <Person kind="fixer" />
      </Billboard>
    </>
  );
}

/** Clubhouse with a glass front and a pergola on the roof, beside a badminton court. */
function Amenities() {
  return (
    <>
      <Patch x={76} y={23} w={23} d={15} className="lx-shadow" />
      <Box x={75} y={22} w={21} d={12} h={6.5} className="lx-club" front={<span className="lx-glassfront" />} right={<span className="lx-wins lx-wins--2" />} />
      <Box x={74.6} y={21.6} w={21.8} d={12.8} h={0.6} z={6.5} className="lx-office-cornice" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Box key={i} x={77 + i * 3} y={24} w={0.6} d={8} h={0.5} z={9} className="lx-pergola" />
      ))}
      {[
        [77, 24],
        [92.2, 24],
        [77, 31.4],
        [92.2, 31.4],
      ].map(([px, py]) => (
        <Box key={`${px}-${py}`} x={px} y={py} w={0.5} d={0.5} h={2.4} z={7.1} className="lx-post" />
      ))}
      <Patch x={74} y={38} w={24} d={15} className="lx-court" />
      <Box x={74.4} y={45.3} w={0.4} d={0.4} h={2.6} className="lx-post" />
      <Box x={97.2} y={45.3} w={0.4} d={0.4} h={2.6} className="lx-post" />
      <Box x={74.8} y={45.4} w={22.4} d={0.2} h={1.3} z={1.2} className="lx-net" />
    </>
  );
}

/** Vendor service bay inside the gate: a kiosk with a striped awning, water cans and a van. */
function Services() {
  return (
    <>
      <Patch x={78} y={57} w={20} d={18} className="lx-shadow lx-shadow--soft" />
      <Box x={79} y={56} w={9} d={6} h={4.6} className="lx-kiosk" front={<span className="lx-kiosk__hatch" />} />
      <Box x={78.4} y={61.6} w={10.2} d={2.6} h={0.3} z={4} className="lx-awning" />
      {[0, 1, 2].map((i) => (
        <Box key={i} x={89.5 + i * 2.2} y={57} w={1.7} d={1.7} h={2.2} className="lx-can" />
      ))}
      <Box x={90.6} y={59.2} w={1.7} d={1.7} h={2.2} className="lx-can" />
      {/* the van, nose towards the gate */}
      <Box x={80} y={67} w={11} d={5} h={4.4} z={0.8} className="lx-van" front={<span className="lx-van__stripe" />} />
      <Box x={91} y={67.3} w={4} d={4.4} h={3.2} z={0.8} className="lx-van-cab" right={<span className="lx-van__screen" />} />
      {[81.5, 88.5, 93].map((wx) => (
        <Box key={wx} x={wx} y={71.6} w={1.8} d={0.6} h={1.8} className="lx-wheel" />
      ))}
    </>
  );
}

/** Community corner: a raised katta round a neem, the notice board, a resident reading it. */
function Community({ step, on }: { step: number; on: boolean }) {
  return (
    <>
      <Box x={22} y={56} w={9} d={9} h={1.1} className="lx-katta" />
      <Tree x={26.5} y={61} z={1.1} kind="neem" s={1.05} />
      <Box x={33.4} y={63} w={0.6} d={0.6} h={3.4} className="lx-post" />
      <Box x={42.2} y={63} w={0.6} d={0.6} h={3.4} className="lx-post" />
      <Box
        x={32.8}
        y={62.6}
        w={10.6}
        d={0.9}
        h={5.6}
        z={2.6}
        className="lx-board"
        front={
          <div className="lx-board__face">
            <span className="lx-paper lx-paper--notice" />
            <span className="lx-paper lx-paper--minutes" data-show={on && step >= 2 ? "" : undefined} />
            <span className="lx-paper lx-paper--poll" />
          </div>
        }
      />
      <Box x={32.6} y={62.4} w={11} d={1.6} h={0.5} z={8.2} className="lx-board-cap" />
      <Billboard x={39} y={68.5} w={2.6} h={5.2} className="lx-person">
        <Person kind="resident" />
      </Billboard>
    </>
  );
}

/** Front gate: pillars, the name arch, boom barrier and the guard cabin. */
function Gate({ open, inside }: { open: boolean; inside: boolean }) {
  return (
    <>
      <Box x={40} y={74.8} w={3} d={4} h={10} className="lx-pillar" />
      <Box x={57} y={74.8} w={3} d={4} h={10} className="lx-pillar" />
      <Box
        x={39.4}
        y={75.4}
        w={21.2}
        d={2.8}
        h={3.2}
        z={10}
        className="lx-arch"
        front={
          <span className="lx-gate-name">
            JODO <span lang="hi">{BRAND_HI}</span>
          </span>
        }
      />
      <Box x={43} y={76.6} w={1.2} d={1.2} h={2.6} className="lx-boom-post" />
      <div className="lx-boom" data-open={open ? "" : undefined} style={{ left: u(44.2), top: u(76.7), width: u(12.6), height: u(0.8), ["--bz" as string]: u(2.2) }}>
        <span />
      </div>
      <Box x={62} y={66} w={8} d={7} h={6} className="lx-cabin" front={<span className="lx-cabin__win" />} right={<span className="lx-cabin__win" />} />
      <Box x={61.3} y={65.3} w={9.4} d={8.4} h={0.7} z={6} className="lx-cabin-roof" />
      <Billboard x={66} y={75.4} w={2.6} h={5.2} className="lx-person">
        <Person kind="guard" />
      </Billboard>
      <Billboard x={50} y={inside ? 66 : 83.5} w={2.6} h={5.2} className="lx-person lx-visitor">
        <Person kind="visitor" />
      </Billboard>
    </>
  );
}

/* ----------------------------------------------------------------- scene */

const TOWER_A: TowerSpec = { name: "A", x: 4, y: 4, w: 18, d: 13, floors: 9, seed: 3 };
const TOWER_B: TowerSpec = { name: "B", x: 27, y: 3, w: 20, d: 14, floors: 12, seed: 8, flatCol: 3 };
const TOWER_C: TowerSpec = { name: "C", x: 52, y: 5, w: 18, d: 13, floors: 7, seed: 5 };

/** Ground rings and pin positions, one place per story. */
const SPOTS: Record<StoryKey, { x: number; y: number; w: number; d: number; pin: { x: number; y: number; z: number } }> = {
  gate: { x: 37, y: 64, w: 36, d: 16, pin: { x: 50, y: 77, z: 14.5 } },
  community: { x: 20, y: 54, w: 25, d: 16, pin: { x: 38, y: 63, z: 9.5 } },
  dues: { x: 1, y: 42, w: 20, d: 14, pin: { x: 9.5, y: 49, z: 9.5 } },
  office: { x: 1, y: 24, w: 24, d: 18, pin: { x: 10.5, y: 33, z: 11 } },
  helpdesk: { x: 73, y: 3, w: 26, d: 21, pin: { x: 81, y: 9.5, z: 7 } },
  amenities: { x: 72, y: 20, w: 27, d: 35, pin: { x: 85.5, y: 28, z: 10.5 } },
  services: { x: 76, y: 54, w: 23, d: 21, pin: { x: 85, y: 64, z: 9 } },
  updates: {
    x: TOWER_B.x - 2,
    y: TOWER_B.y - 2,
    w: TOWER_B.w + 4,
    d: TOWER_B.d + 6,
    pin: { x: TOWER_B.x + ((TOWER_B.flatCol! + 0.5) / Math.round(TOWER_B.w / 3.6)) * TOWER_B.w, y: TOWER_B.y + TOWER_B.d + 0.5, z: towerTop(TOWER_B) - 1.5 },
  },
};

function Landmark({ id, children }: { id: StoryKey; children: ReactNode }) {
  return <div className="lx-landmark" data-place={id}>{children}</div>;
}

function Scene({ story, step, demo }: { story: StoryKey | null; step: number; demo: boolean }) {
  const gateOpen = story === "gate" && step >= 2;
  return (
    <div className="lx-world" data-story={story ?? "none"} data-step={step}>
      {/* the diorama base, courtyard, road outside the gate */}
      <Box x={0} y={0} w={100} d={88} h={3.5} z={-3.5} className="lx-base" />
      <div className="lx-ground" />
      <Patch x={0} y={79} w={100} d={9} className="lx-road" />
      <Patch x={24} y={22} w={47} d={34} className="lx-lawn" style={{ borderRadius: u(9) }} />
      <Patch x={45} y={46} w={10} d={33} className="lx-path" />
      <Patch x={37} y={26} w={26} d={24} className="lx-path lx-path--round" style={{ borderRadius: "50%" }} />
      <Patch x={45} y={33} w={10} d={10} className="lx-planter" style={{ borderRadius: "50%" }} />
      <Patch x={6} y={17} w={60} d={5} className="lx-path" />
      <Patch x={18} y={40} w={27} d={4} className="lx-path" />
      <Patch x={55} y={42} w={20} d={4} className="lx-path" />

      {/* place highlights sit on the ground, under everything that stands */}
      {story && <Spot k={story} on {...SPOTS[story]} />}

      {/* compound wall with the gate gap in front */}
      <Box x={0} y={0} w={100} d={1.2} h={2.6} className="lx-wall" />
      <Box x={0} y={1.2} w={1.2} d={75.6} h={2.6} className="lx-wall" />
      <Box x={98.8} y={1.2} w={1.2} d={75.6} h={2.6} className="lx-wall" />
      <Box x={0} y={76.8} w={40} d={1.2} h={2.6} className="lx-wall" />
      <Box x={60} y={76.8} w={40} d={1.2} h={2.6} className="lx-wall" />

      <Landmark id="updates"><Tower {...TOWER_A} /><Tower {...TOWER_B} /><Tower {...TOWER_C} /></Landmark>
      <Landmark id="office"><Office /></Landmark>
      <Landmark id="dues"><Accounts /></Landmark>
      <Landmark id="helpdesk"><Maintenance /></Landmark>
      <Landmark id="amenities"><Amenities /></Landmark>
      {demo && <Landmark id="services"><Services /></Landmark>}
      <Landmark id="community"><Community step={step} on={story === "community"} /></Landmark>
      <Landmark id="gate"><Gate open={gateOpen} inside={gateOpen} /></Landmark>

      {/* trees, benches, lamps */}
      <Tree x={30} y={34} kind="gulmohar" s={1} />
      <Tree x={66} y={30} kind="neem" s={0.95} />
      <Tree x={68} y={52} kind="gulmohar" s={0.9} />
      <Tree x={6} y={70} kind="palm" s={1} />
      <Tree x={14} y={64} kind="neem" s={0.85} />
      <Tree x={72} y={74} kind="palm" s={0.95} />
      <Tree x={24} y={20} kind="neem" s={0.75} />
      <Box x={58} y={36} w={1.6} d={5} h={1.2} className="lx-bench" />
      <Box x={33} y={45} w={5} d={1.6} h={1.2} className="lx-bench" />
      <Lamp x={43} y={70} />
      <Lamp x={57} y={56} />
      <Lamp x={20} y={44} />
    </div>
  );
}

/* ----------------------------------------------------------------- shell */

export function SocietyScene({ demo }: { demo: boolean }) {
  const [story, setStory] = useState<StoryKey | null>(null);
  const [step, setStep] = useState(0);
  const [angle, setAngle] = useState(34);
  const [dragging, setDragging] = useState(false);
  const pointer = useRef<{ id: number; start: number; angle: number; moved: boolean } | null>(null);
  const clampAngle = (value: number) => Math.min(64, Math.max(4, value));
  const stops = tourStops(demo);
  const active = stops.find((stop) => stop.id === story);
  const directory = useRef<HTMLDivElement>(null);

  function pick(id: StoryKey | null) {
    if (id === null && story) {
      directory.current?.querySelector<HTMLButtonElement>(`[data-feature="${story}"]`)?.focus({ preventScroll: true });
    }
    setStory(id);
    setStep(0);
  }

  return (
    <figure className="lx-scene m-0" data-story={story ?? "none"} data-step={step} aria-label="Interactive society tour">
      <div className="lx-stage-box">
        <div className="lx-stage" aria-hidden="true" data-cam={story ?? "overview"} data-dragging={dragging || undefined}
          style={{ "--rz": `${angle}deg` } as CSSProperties}
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0) {
              pointer.current = { id: event.pointerId, start: event.clientX, angle, moved: false };
            }
          }}
          onPointerMove={(event) => {
            const gesture = pointer.current;
            if (!gesture || gesture.id !== event.pointerId) return;
            const distance = event.clientX - gesture.start;
            if (!gesture.moved && Math.abs(distance) < 6) return;
            if (!gesture.moved) {
              event.currentTarget.setPointerCapture(event.pointerId);
              gesture.moved = true;
              setDragging(true);
            }
            setAngle(clampAngle(gesture.angle + distance / 3));
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => { pointer.current = null; setDragging(false); }}
          onPointerLeave={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) pointer.current = null;
          }}
          onClick={(event) => {
            const moved = pointer.current?.moved;
            pointer.current = null;
            if (moved) return;
            const place = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-place]")?.dataset.place : undefined;
            const stop = stops.find((item) => item.id === place);
            if (stop) pick(stop.id);
          }}>
          <div className="lx-tilt">
            <Scene story={story} step={step} demo={demo} />
          </div>
        </div>
        <div className="lx-camera" role="group" aria-label="Courtyard view">
          <button type="button" onClick={() => setAngle(value => clampAngle(value - 15))} disabled={angle <= 4} aria-label="Rotate left">←</button>
          <button type="button" onClick={() => setAngle(34)} disabled={angle === 34}>Reset view</button>
          <button type="button" onClick={() => setAngle(value => clampAngle(value + 15))} disabled={angle >= 64} aria-label="Rotate right">→</button>
        </div>
      </div>

      <div className="lx-story">
        <div className="lx-story__header">
          <h2 id="lx-tour-title" className="lx-story__heading">Explore the society</h2>
          {active && <button type="button" className="lx-overview" onClick={() => pick(null)}>Show whole society</button>}
        </div>
        <div ref={directory} className="lx-story__picker" role="group" aria-labelledby="lx-tour-title">
          {stops.map((stop) => (
            <button type="button" key={stop.id} className="lx-chip" data-feature={stop.id}
              aria-pressed={story === stop.id} aria-controls="lx-story-panel" onClick={() => pick(stop.id)}>
              {stop.label}
            </button>
          ))}
        </div>

        <div id="lx-story-panel" className="lx-story__panel" aria-live="polite">
          {active ? (
            <>
              <p className="lx-story__place">{active.place} · Example</p>
              <h3 className="lx-story__title">{active.title}</h3>
              <ol className="lx-steps" aria-label={active.title}>
                {active.steps.map((entry, i) => (
                  <li key={entry.label}>
                    <button type="button" className="lx-step" aria-current={i === step ? "step" : undefined}
                      aria-controls="lx-step-detail" onClick={() => setStep(i)}>
                      <span aria-hidden="true">{i + 1}</span> {entry.label}
                    </button>
                  </li>
                ))}
              </ol>
              <p className="lx-step__text" id="lx-step-detail">{active.steps[step].text}</p>
            </>
          ) : (
            <p className="lx-story__hint">Drag to rotate. Tap a building or choose a feature to see how it works.</p>
          )}
        </div>
      </div>
      <figcaption className="sr-only">A model of an apartment society. The feature directory describes every stop.</figcaption>
    </figure>
  );
}
