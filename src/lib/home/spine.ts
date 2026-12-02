/**
 * Spine ink: one long brush stroke down the timeline, revealed in step with the scroll.
 * The same ink-tip position drives the dot highlight, so a dot lights up exactly when the ink reaches it.
 * The tip is also a light: lit smoke rises from it into the wet stroke above, and puffs as the tip passes a node.
 */
import { buildBrush, buildWash, type BrushPt } from "../ink/builders";
import { paint, type Seg } from "../ink/paint";
import { rng, smooth } from "../ink/random";
import { reduceMotion } from "../motion";
import { inkMask } from "../spine-mask";
import { onThemeChange } from "../theme";
import { entryEl, visibleEntries } from "./data";

const tl = document.getElementById("timeline")!;
const spineInk = document.createElement("canvas"), inkTip = document.createElement("span");
spineInk.className = "spine-ink"; inkTip.className = "ink-tip";
spineInk.setAttribute("aria-hidden", "true"); inkTip.setAttribute("aria-hidden", "true");
// Three wisps of the ink wash, rising on staggered cycles through the tip's light.
const tipSmoke = document.createElement("div");
tipSmoke.className = "tip-smoke"; tipSmoke.setAttribute("aria-hidden", "true");
tipSmoke.innerHTML = "<b></b><i><canvas></canvas></i><i><canvas></canvas></i><i><canvas></canvas></i>";
const smokeCore = tipSmoke.firstElementChild as HTMLElement;
tl.prepend(tipSmoke, spineInk, inkTip);
const spineDrop = tl.querySelector(".spine-drop");

let spineLen = 0, lastTip = 0, lastTipTime = 0, tipRest = 0, nodeYs: number[] = [], smokeKey = "";
const NODE_OFFSET = 15; // node centre, measured from the top of its entry
const BOTTOM_GAP = 136; // the spine stops this far above the timeline's end
export const nodeY = (el: HTMLElement) => el.getBoundingClientRect().top - tl.getBoundingClientRect().top + NODE_OFFSET;

/** Where the ink tip would be at scroll position `sY`. */
export function tipAt(sY: number) {
  // Normally the tip rides 38% down the viewport; over the last stretch of scrolling it blends to the end of the
  // spine, so the final dots and the ink drop are reached exactly at the bottom of the page.
  const vh = innerHeight, max = document.documentElement.scrollHeight - vh, tlTop = tl.getBoundingClientRect().top + scrollY;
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
  spineLen = Math.max(0, tl.clientHeight - BOTTOM_GAP);
  const W = 40, H = Math.ceil(spineLen), dpr = H * 2 > 30000 ? 1 : Math.min(2, devicePixelRatio || 1);
  const nodes = visibleEntries().map(e => nodeY(entryEl(e.id)));
  const color = getComputedStyle(spineInk).getPropertyValue("--brush").trim() || "#1A2130";
  const key = [H, dpr, color, ...nodes.map(Math.round)].join(",");
  nodeYs = nodes;
  paintTipSmoke();
  if (key === layoutKey) return updateSpineInk();
  layoutKey = key;

  spineInk.style.height = H + "px";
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

/** Paints the smoke wisps once per size and theme (each is a seeded ink wash, so they never change shape). */
function paintTipSmoke() {
  const cs = [...tipSmoke.querySelectorAll("canvas")], w = cs[0].clientWidth, h = cs[0].clientHeight;
  const color = getComputedStyle(tipSmoke).getPropertyValue("--smoke").trim(), key = `${color}|${w}x${h}`;
  if (!w || key === smokeKey) return;
  smokeKey = key;
  // dpr 1: it's soft smoke, and smaller textures are cheaper to move every frame. The soft oval edge is baked
  // into the pixels here rather than applied as a CSS mask, which would be recomputed as the wisps animate.
  cs.forEach((c, k) => {
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = color;
    paint(ctx, buildWash(w, h, 901 + k * 77));
    ctx.globalCompositeOperation = "destination-in";
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(w / 2, h / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    [[0, 1], [.25, .85], [.5, .45], [.72, .16], [.88, .04], [1, 0]].forEach(([o, a]) => g.addColorStop(o, `rgb(0 0 0 / ${a})`));
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
    ctx.globalCompositeOperation = "source-over";
  });
}
const PUFF: Keyframe[] = [{ opacity: .8, transform: "none" }, { opacity: 1, transform: "scale(1.45)", offset: .25 }, { opacity: .8, transform: "none" }];
function puff() { smokeCore.animate(PUFF, { duration: 1400, easing: "cubic-bezier(.2, .7, .3, 1)" }); }

/* The smoke trails the tip a touch. A per-frame ease toward the tip, rather than a CSS transition restarted by
   every scroll event (which stutters), and it stops as soon as it has caught up. */
let smokeY = NaN, smokeTarget = 0, smokeRaf = 0, smokeT = 0;
function followSmoke(now: number) {
  const k = 1 - Math.exp(-Math.max(0, now - smokeT) / 110); smokeT = Math.max(smokeT, now);
  smokeY += (smokeTarget - smokeY) * k;
  if (Math.abs(smokeTarget - smokeY) < .3) smokeY = smokeTarget;
  tipSmoke.style.transform = `translate3d(0, ${smokeY.toFixed(1)}px, 0)`;
  smokeRaf = smokeY === smokeTarget ? 0 : requestAnimationFrame(followSmoke);
}
function moveSmoke(tip: number) {
  smokeTarget = tip;
  if (reduceMotion || isNaN(smokeY)) { smokeY = tip; tipSmoke.style.transform = `translate3d(0, ${tip}px, 0)`; return; }
  if (!smokeRaf) { smokeT = performance.now(); smokeRaf = requestAnimationFrame(followSmoke); }
}

export function updateSpineInk() {
  const tip = tipPosition(), now = performance.now(), prev = lastTip;
  const v = Math.abs(tip - lastTip) / Math.max(16, now - lastTipTime) * 16; // px per frame
  lastTip = tip; lastTipTime = now;
  inkMask(spineInk, tip);
  const stretch = reduceMotion ? 1 : 1 + Math.min(1.6, v / 18); // the wet tip elongates when you scroll fast
  inkTip.style.transform = `translateY(${tip}px)`;
  inkTip.style.setProperty("--stretch", String(stretch));
  clearTimeout(tipRest); tipRest = window.setTimeout(() => inkTip.style.setProperty("--stretch", "1"), 90);
  inkTip.style.opacity = tip > 4 && tip < spineLen - 4 ? "1" : "0";
  moveSmoke(tip);
  tipSmoke.classList.toggle("on", tip > 4 && tip < spineLen - 4);
  if (!reduceMotion && nodeYs.some(ny => (prev < ny && tip >= ny) || (prev > ny && tip <= ny))) puff();
  spineDrop?.classList.toggle("filled", tip >= spineLen - 1);
}

export function initSpine() {
  let q = 0;
  const queue = () => { cancelAnimationFrame(q); q = requestAnimationFrame(layoutSpineInk); };
  addEventListener("scroll", updateSpineInk, { passive: true });
  addEventListener("resize", queue);
  if ("ResizeObserver" in window) new ResizeObserver(queue).observe(tl);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(queue);
  addEventListener("load", queue);
  // Synchronous on a theme change, so the ink-circle reveal captures the new ink.
  onThemeChange(layoutSpineInk);
}
