/**
 * Entry entrances.
 *
 * Entrance ("file flip", scroll-scrubbed): each entry's content is hinged at its top edge and swings down into
 * place as it scrolls up the screen, its lines trailing a beat behind; leaving the top, it tips back and fades.
 * It runs every time, in both directions, and is purely a function of scroll position, so J/K, the ruler and
 * the palette can jump anywhere and the entry is simply in the right pose. Entries already on screen when the
 * page loads start in place.
 */
import { reduceMotion } from "../motion";
import { onThemeChange } from "../theme";
import { buildWash } from "../ink/builders";
import { paint } from "../ink/paint";

/** How far you scroll for a flip to complete, in 42%-of-viewport units (the prototype's "1800ms"). */
const FLIP = 1.8;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * The pose of one entry, purely from where it sits on screen: `top`/`bottom` of the entry relative to the viewport
 * (of height `vh`), and whether it was already on screen at load (`landed`, it starts flat). `p` is the flip's
 * progress (0 hinged back, 1 flat); `fog` is the cloud's opacity and `drop` how far it has sunk (or, leaving the
 * top, how far it still has to settle). Shared with the blog's live demo.
 */
export function entrancePose(top: number, bottom: number, vh: number, landed: boolean, dropPx = 70) {
  const p = landed ? 1 : clamp((vh * .96 - top) / (vh * .42 * FLIP));
  let pose = "", origin = "50% 0", opacity = "", fog = 0, drop = 0;
  if (p < 1) {
    const e = easeOut(p);
    pose = `perspective(1400px) rotateX(${(-82 * (1 - e)).toFixed(2)}deg)`;
    opacity = clamp(e * 1.4).toFixed(3);
    // The cloud thins and sinks away as the entry swings flat; it is gone exactly when the flip lands.
    fog = 1 - easeOut(clamp(p * 1.08)); drop = (1 - fog) * dropPx;
  } else {
    // Leaving the top: tip back and fade, like a page turning away.
    const f = clamp(bottom / (vh * .32));
    if (f < 1) {
      pose = `perspective(1400px) rotateX(${((1 - f) * 12).toFixed(2)}deg) translateY(${(-(1 - f) * 14).toFixed(1)}px) scale(${(1 - (1 - f) * .03).toFixed(4)})`;
      origin = "50% 100%"; opacity = (.2 + .8 * f).toFixed(3);
      // Leaving the top, cloud settles down onto it from above (never rising).
      fog = 1 - f; drop = -(1 - fog) * dropPx;
    }
  }
  return { p, pose, origin, opacity, fog, drop };
}
/** Line `i` of an entry trails the flip a little; all of them are home exactly when the flip is. */
export function lineReveal(p: number, i: number) {
  const lag = Math.min(.4, i * .05), q = easeOut(clamp((p * 1.35 - .25 - lag) / (1.1 - lag)));
  return { opacity: q.toFixed(3), transform: q < 1 ? `translateY(${((1 - q) * 9).toFixed(1)}px)` : "" };
}

type Item = { el: HTMLElement; grid: HTMLElement; lines: HTMLElement[]; fog: HTMLElement; top: number; h: number; pose: string; linesPose: string; fogPose: string };

/**
 * The cloud veil: two soft washes painted once per theme and shared by every entry as CSS backgrounds
 * (--cloud-1/--cloud-2 on the timeline), so a page of entries costs two small images, not a canvas each.
 */
const cloudKeys = new WeakMap<HTMLElement, string>(), cloudUrls = new WeakMap<HTMLElement, string[]>();
/** Paints the cloud images in `probe`'s --cloud color and sets them as --cloud-1/2 on `tl` (also used by the blog demo). */
export function paintClouds(tl: HTMLElement, probe: HTMLElement) {
  const color = getComputedStyle(probe).getPropertyValue("--cloud").trim();
  if (!color || color === cloudKeys.get(tl)) return;
  cloudKeys.set(tl, color);
  const urls = cloudUrls.get(tl) ?? []; cloudUrls.set(tl, urls);
  const W = 560, H = 400;
  [0, 1].forEach(k => {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d")!; ctx.fillStyle = color;
    paint(ctx, buildWash(W, H, 1301 + k * 211));
    c.toBlob(b => {
      if (!b || cloudKeys.get(tl) !== color) return;
      if (urls[k]) URL.revokeObjectURL(urls[k]);
      urls[k] = URL.createObjectURL(b);
      tl.style.setProperty(`--cloud-${k + 1}`, `url(${urls[k]})`);
    });
  });
}

export function initEntrances() {
  const items: Item[] = [...document.querySelectorAll<HTMLElement>(".timeline .entry")].map(el => {
    const grid = el.querySelector<HTMLElement>(".entry-grid")!;
    // In reading order: the header, each point, the skills, then the shot, widget and links beside or below.
    const lines = [...grid.querySelectorAll<HTMLElement>(":scope > div > .entry-head, :scope > div > .points > li, :scope > div > .skills-label, :scope > div > .skills, :scope > div > p, :scope > :not(:first-child)")];
    const fog = document.createElement("div");
    fog.className = "entry-fog"; fog.setAttribute("aria-hidden", "true");
    fog.innerHTML = "<i></i><i></i>";
    return { el, grid, lines, fog, top: 0, h: 0, pose: "", linesPose: "", fogPose: "" };
  });

  if (reduceMotion) return;
  items.forEach(it => it.el.append(it.fog));
  const tl = document.querySelector<HTMLElement>(".timeline");
  if (tl && items[0]) { paintClouds(tl, items[0].fog); onThemeChange(() => paintClouds(tl, items[0].fog)); }

  /* Entry positions on the page, measured only when layout changes (the flip is a transform on the content, so it
     never moves the entry box). Each frame then just writes styles, with no layout reads. */
  function measure() {
    for (const it of items) { if (it.el.classList.contains("hidden")) continue; const r = it.el.getBoundingClientRect(); it.top = r.top + scrollY; it.h = r.height; }
  }

  /* ---------- Entrance: a pure function of scroll position ---------- */
  function update() {
    const vh = innerHeight;
    for (const it of items) {
      if (it.el.classList.contains("hidden")) continue;
      const top = it.top - scrollY, { p, pose, origin, opacity, fog, drop } = entrancePose(top, top + it.h, vh, it.top < vh * .8);
      const key = pose + opacity;
      if (key !== it.pose) {
        it.pose = key;
        it.grid.style.transform = pose; it.grid.style.transformOrigin = pose ? origin : ""; it.grid.style.opacity = opacity;
      }
      const fk = fog < .005 ? "" : `${fog.toFixed(3)}|${drop.toFixed(1)}`;
      if (fk !== it.fogPose) {
        it.fogPose = fk;
        it.fog.style.opacity = fk ? fog.toFixed(3) : "";
        it.fog.style.transform = fk ? `translateY(${drop.toFixed(1)}px)` : "";
        it.fog.classList.toggle("on", !!fk);
      }
      // (Below the screen p is 0 and above it 1, so off-screen entries are only written once.)
      const lk = p >= 1 ? "" : p.toFixed(3);
      if (lk !== it.linesPose) {
        it.linesPose = lk;
        it.lines.forEach((x, i) => {
          if (p >= 1) { x.style.opacity = ""; x.style.transform = ""; return; }
          const l = lineReveal(p, i); x.style.opacity = l.opacity; x.style.transform = l.transform;
        });
      }
    }
  }
  let ticking = false;
  const schedule = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } };
  addEventListener("scroll", schedule, { passive: true });
  const relayout = () => { measure(); schedule(); };
  addEventListener("resize", relayout);
  // Filters, widgets and fonts change heights: re-measure whenever the page's size changes.
  if ("ResizeObserver" in window) new ResizeObserver(relayout).observe(document.body);
  document.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => setTimeout(relayout, 0)));
  measure(); update();
}
