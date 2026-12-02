/**
 * Spine ink: one long brush stroke down the timeline, revealed in step with the scroll.
 * The same ink-tip position drives the dot highlight, so a dot lights up exactly when the ink reaches it.
 * The tip is wet: when you stop scrolling a bead of ink slowly swells beneath it and, if you stay, falls in slow
 * motion to the next moment in time, landing with a single ripple. Passing a node while scrolling ripples it too.
 * Nothing loops: at rest after the drop has fallen, the timeline is just a still line.
 */
import { buildBrush, type BrushPt } from "../ink/builders";
import { paint, type Seg } from "../ink/paint";
import { rng, smooth } from "../ink/random";
import { reduceMotion } from "../motion";
import { onThemeChange } from "../theme";
import { entryEl, visibleEntries } from "./data";

const tl = document.getElementById("timeline")!;
const spineInk = document.createElement("canvas"), inkTip = document.createElement("span");
spineInk.className = "spine-ink"; inkTip.className = "ink-tip";
spineInk.setAttribute("aria-hidden", "true"); inkTip.setAttribute("aria-hidden", "true");
const drop = document.createElement("span");
drop.className = "ink-drop"; drop.setAttribute("aria-hidden", "true");
/* The stroke is revealed down to the tip by two opposing translations: the clip box rides up so its bottom edge
   (with a fixed 26px wet fade) sits at the tip, and the canvas inside rides down by the same amount, so it stays put.
   Both are plain transforms the compositor moves, so the tall canvas is never repainted while you scroll. */
const spineClip = document.createElement("div");
spineClip.className = "spine-clip"; spineClip.append(spineInk);
tl.prepend(spineClip, inkTip, drop);
const spineDrop = tl.querySelector(".spine-drop");

let spineLen = 0, lastTip = 0, lastTipTime = 0, tipRest = 0, nodeYs: number[] = [], nodeIds = "";
/* The timeline's page offset and the scroll range, measured only when layout changes, so the per-frame path
   (tip position, dots, drop) never reads layout and never forces the browser to recompute it mid-frame. */
let tlTop = NaN, docMax = 0;
function measure() { tlTop = tl.getBoundingClientRect().top + scrollY; docMax = document.documentElement.scrollHeight - innerHeight; }
/** Node positions from the last layout, with the ids they belong to (so callers can tell if they're stale). */
export const spineNodes = () => ({ ids: nodeIds, ys: nodeYs });
const NODE_OFFSET = 15; // node centre, measured from the top of its entry
const BOTTOM_GAP = 136; // the spine stops this far above the timeline's end
export const nodeY = (el: HTMLElement) => el.getBoundingClientRect().top - tl.getBoundingClientRect().top + NODE_OFFSET;

/** Where the ink tip would be at scroll position `sY`. */
export function tipAt(sY: number) {
  // Normally the tip rides 38% down the viewport; over the last stretch of scrolling it blends to the end of the
  // spine, so the final dots and the ink drop are reached exactly at the bottom of the page.
  if (isNaN(tlTop)) measure();
  const vh = innerHeight, max = docMax;
  const k = Math.min(1, Math.max(0, (sY - (max - vh * .8)) / (vh * .8))), f = k * k * (3 - 2 * k);
  const base = Math.min(spineLen, Math.max(0, vh * .38 - (tlTop - sY)));
  return base + (spineLen - base) * f;
}
export const tipPosition = () => tipAt(scrollY);

let layoutKey = "", paintJob = 0;
const BAND = 120; // px of spine per paint slice: the canvas rasterizes each slice's work when its task ends, so slices stay tiny

/**
 * Paints the whole stroke, but only when its geometry or ink color changed. The band around the ink tip is
 * painted at once and the rest one small slice per idle callback, so a tall timeline never blocks the main thread.
 * Every segment is the same ink color, so the order they're painted in doesn't change a single pixel.
 */
export function layoutSpineInk() {
  measure();
  spineLen = Math.max(0, tl.clientHeight - BOTTOM_GAP);
  const W = 40, H = Math.ceil(spineLen), dpr = H * 2 > 30000 ? 1 : Math.min(2, devicePixelRatio || 1);
  const vis = visibleEntries(), nodes = vis.map(e => nodeY(entryEl(e.id)));
  const color = getComputedStyle(spineInk).getPropertyValue("--brush").trim() || "#1A2130";
  const key = [H, dpr, color, ...nodes.map(Math.round)].join(",");
  nodeYs = nodes; nodeIds = vis.map(e => e.id).join();
  if (key === layoutKey) return updateSpineInk();
  layoutKey = key;

  spineInk.style.height = spineClip.style.height = H + "px";
  spineInk.width = W * dpr; spineInk.height = Math.max(1, Math.round(H * dpr));
  const ctx = spineInk.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const R = rng(1234), wob = smooth(R, 3, 1), wob2 = smooth(R, 3, 6), press = smooth(R, 4, 2);
  const pts: BrushPt[] = [];
  for (let y = 0; y <= H; y += 3) {
    // ink pools where the brush pauses at each moment in time, and thins between them
    let p = .5 + press(y / 420) * .14;
    for (const ny of nodes) { const d = (y - ny) / 18; if (Math.abs(d) < 4) p += Math.exp(-d * d) * .75; }
    pts.push({ x: W / 2 + wob(y / 900) * 1.4 + wob2(y / 140) * .45, y, p });
  }
  const segs = buildBrush(pts, 9, 77, 2, 12);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = "round"; ctx.lineJoin = "round";

  // Group segments into horizontal bands, nearest the ink tip first.
  const bands: Seg[][] = Array.from({ length: Math.ceil((H + 1) / BAND) + 1 }, () => []);
  for (const sg of segs) bands[Math.max(0, Math.floor(("poly" in sg ? sg.poly[0][1] : "line" in sg ? sg.line[1] : 0) / BAND))].push(sg);
  const here = Math.floor(tipPosition() / BAND);
  const order = bands.map((_, i) => i).sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
  const job = ++paintJob;
  const first = order.splice(0, Math.ceil(innerHeight * 1.5 / BAND));
  first.forEach(i => paint(ctx, bands[i]));
  updateSpineInk();
  const idle = (cb: () => void) => "requestIdleCallback" in window ? requestIdleCallback(cb, { timeout: 200 }) : setTimeout(cb, 16);
  const next = () => {
    if (job !== paintJob) return; // a newer layout took over
    // Whatever is nearest the tip right now, so ink is already there if you've scrolled ahead.
    const now = tipPosition() / BAND;
    const pick = order.reduce((best, b, i) => Math.abs(b - now) < Math.abs(order[best] - now) ? i : best, 0);
    paint(ctx, bands[order.splice(pick, 1)[0]]);
    if (order.length) idle(next);
  };
  idle(next);
}

/* ---------- The ink drop ---------- */
const at = (y: number, sx: number, sy: number) => `translate3d(0, ${y.toFixed(1)}px, 0) scale(${sx}, ${sy})`;
let dropTimer = 0, swell: Animation | null = null, falling = false;

/** Scrolling resets the drop: a bead still forming draws back into the tip, and a new one starts once you stop. */
function scheduleDrop() {
  clearTimeout(dropTimer);
  if (swell) {
    const from = getComputedStyle(drop).transform, s = swell; swell = null; s.cancel();
    drop.animate([{ transform: from, opacity: 1 }, { transform: from + " scale(0)", opacity: 0 }], { duration: 160, easing: "ease-in" });
  }
  dropTimer = window.setTimeout(formDrop, 700);
}
function formDrop() {
  const tip = lastTip;
  if (falling || document.hidden || !(tip > 4 && tip < spineLen - 30)) return;
  swell = drop.animate([
    { transform: at(tip, .2, .2), opacity: 0 },
    { transform: at(tip, .7, .7), opacity: 1, offset: .3 },
    { transform: at(tip, 1, 1), offset: .72 },
    { transform: at(tip + 2, .88, 1.3) }, // the neck stretches just before it lets go
  ], { duration: 2200, easing: "ease-in-out", fill: "forwards" });
  swell.onfinish = () => { if (!swell) return; const s = swell; swell = null; fall(tip, s); };
}
function fall(from: number, prev: Animation) {
  falling = true;
  const next = nodeYs.find(ny => ny > from + 14), to = next ?? spineLen, d = to - from;
  const f = drop.animate([
    { transform: at(from + 2, .88, 1.3), opacity: 1 },
    { transform: at(to - 7, .72, 1.6), opacity: 1 },
  ], { duration: Math.min(2600, 1000 + d * 1.4), easing: "cubic-bezier(.5, .05, .75, .45)", fill: "forwards" }); // slow-motion gravity
  prev.cancel();
  f.onfinish = () => {
    drop.animate([{ transform: at(to - 7, .72, 1.6), opacity: 1 }, { transform: at(to - 2, 2, .3), opacity: 0 }], { duration: 220, easing: "ease-out" });
    f.cancel(); falling = false;
    if (next !== undefined) ripple(to);
  };
}
/** One thin ring spreading from a node, like a drop landing on still water. */
function ripple(y: number) {
  const r = document.createElement("span");
  r.className = "node-ripple"; r.setAttribute("aria-hidden", "true"); r.style.top = y + "px";
  tl.append(r);
  r.animate([{ transform: "scale(.6)", opacity: .5 }, { transform: "scale(2.8)", opacity: 0 }], { duration: 1300, easing: "cubic-bezier(.2, .7, .3, 1)" }).onfinish = () => r.remove();
}

export function updateSpineInk() {
  const tip = tipPosition(), now = performance.now(), prev = lastTip;
  const v = Math.abs(tip - lastTip) / Math.max(16, now - lastTipTime) * 16; // px per frame
  lastTip = tip; lastTipTime = now;
  const off = Math.max(0, spineLen - tip).toFixed(1);
  spineClip.style.transform = `translate3d(0, -${off}px, 0)`; spineInk.style.transform = `translate3d(0, ${off}px, 0)`;
  const stretch = reduceMotion ? 1 : 1 + Math.min(1.6, v / 18); // the wet tip elongates when you scroll fast
  inkTip.style.transform = `translateY(${tip}px)`;
  inkTip.style.setProperty("--stretch", String(stretch));
  clearTimeout(tipRest); tipRest = window.setTimeout(() => inkTip.style.setProperty("--stretch", "1"), 90);
  inkTip.style.opacity = tip > 4 && tip < spineLen - 4 ? "1" : "0";
  if (!reduceMotion) {
    if (tip !== prev || !dropTimer) scheduleDrop();
    nodeYs.forEach(ny => { if ((prev < ny && tip >= ny) || (prev > ny && tip <= ny)) ripple(ny); });
  }
  spineDrop?.classList.toggle("filled", tip >= spineLen - 1);
}

export function initSpine() {
  let q = 0;
  const queue = () => { cancelAnimationFrame(q); q = requestAnimationFrame(layoutSpineInk); };
  let f = 0;
  addEventListener("scroll", () => { if (!f) f = requestAnimationFrame(() => { f = 0; updateSpineInk(); }); }, { passive: true });
  addEventListener("resize", queue);
  // The body too: anything above the timeline changing height moves it without resizing it.
  if ("ResizeObserver" in window) { const ro = new ResizeObserver(queue); ro.observe(tl); ro.observe(document.body); }
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(queue);
  addEventListener("load", queue);
  // Synchronous on a theme change, so the ink-circle reveal captures the new ink.
  onThemeChange(layoutSpineInk);
}
