/**
 * Entry entrances and the lit smoke behind the active entry.
 *
 * Entrance ("file flip", scroll-scrubbed): each entry's content is hinged at its top edge and swings down into
 * place as it scrolls up the screen, its lines trailing a beat behind; leaving the top, it tips back and fades.
 * It runs every time, in both directions, and is purely a function of scroll position, so J/K, the ruler and
 * the palette can jump anywhere and the entry is simply in the right pose. Entries already on screen when the
 * page loads start in place.
 *
 * Lit smoke: the active entry (chosen by the ink tip in timeline.ts) gets two layers of the ink wash drifting
 * through a soft light from the spine side, like a cloud catching light.
 */
import { buildWash } from "../ink/builders";
import { paint } from "../ink/paint";
import { reduceMotion } from "../motion";
import { onThemeChange } from "../theme";

/** How far you scroll for a flip to complete, in 42%-of-viewport units (the prototype's "1800ms"). */
const FLIP = 1.8;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

type Item = { el: HTMLElement; grid: HTMLElement; lines: HTMLElement[]; smoke: HTMLElement; pose: string; linesPose: string; painted: string };

export function initEntrances() {
  const items: Item[] = [...document.querySelectorAll<HTMLElement>(".timeline .entry")].map(el => {
    const grid = el.querySelector<HTMLElement>(".entry-grid")!;
    // In reading order: the header, each point, the skills, then the shot, widget and links beside or below.
    const lines = [...grid.querySelectorAll<HTMLElement>(":scope > div > .entry-head, :scope > div > .points > li, :scope > div > .skills-label, :scope > div > .skills, :scope > div > p, :scope > :not(:first-child)")];
    const smoke = document.createElement("div");
    smoke.className = "lit-smoke"; smoke.setAttribute("aria-hidden", "true");
    smoke.innerHTML = "<canvas></canvas><canvas></canvas>";
    el.prepend(smoke);
    return { el, grid, lines, smoke, pose: "", linesPose: "", painted: "" };
  });

  /* ---------- Lit smoke ---------- */
  function paintSmoke(it: Item) {
    const color = getComputedStyle(it.smoke).getPropertyValue("--smoke").trim();
    const key = `${color}|${it.smoke.clientWidth}x${it.smoke.clientHeight}`;
    if (!it.smoke.clientWidth || it.painted === key) return;
    it.painted = key;
    const seed = it.el.id.length * 37 + it.el.id.charCodeAt(0);
    it.smoke.querySelectorAll("canvas").forEach((c, k) => {
      const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      const ctx = c.getContext("2d")!;
      ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      paint(ctx, buildWash(w, h, seed + k * 101));
    });
  }
  // Paint an entry's smoke the moment it becomes active (timeline.ts toggles the class).
  const mo = new MutationObserver(recs => recs.forEach(r => {
    const it = items.find(i => i.el === r.target);
    if (it?.el.classList.contains("active")) paintSmoke(it);
  }));
  items.forEach(it => mo.observe(it.el, { attributes: true, attributeFilter: ["class"] }));
  const repaint = () => items.forEach(it => { it.painted = ""; if (it.el.classList.contains("active")) paintSmoke(it); });
  onThemeChange(repaint);
  let rz = 0;
  addEventListener("resize", () => { clearTimeout(rz); rz = window.setTimeout(repaint, 200); });
  repaint();

  if (reduceMotion) return;

  /* ---------- Entrance: a pure function of scroll position ---------- */
  function update() {
    const vh = innerHeight;
    for (const it of items) {
      if (it.el.classList.contains("hidden")) continue;
      const r = it.el.getBoundingClientRect();
      const p = r.top + scrollY < vh * .8 ? 1 : clamp((vh * .96 - r.top) / (vh * .42 * FLIP));
      let pose = "", origin = "50% 0", opacity = "";
      if (p < 1) {
        const e = easeOut(p);
        pose = `perspective(1400px) rotateX(${(-82 * (1 - e)).toFixed(2)}deg)`;
        opacity = clamp(e * 1.4).toFixed(3);
      } else {
        // Leaving the top: tip back and fade, like a page turning away.
        const f = clamp(r.bottom / (vh * .32));
        if (f < 1) {
          pose = `perspective(1400px) rotateX(${((1 - f) * 12).toFixed(2)}deg) translateY(${(-(1 - f) * 14).toFixed(1)}px) scale(${(1 - (1 - f) * .03).toFixed(4)})`;
          origin = "50% 100%"; opacity = (.2 + .8 * f).toFixed(3);
        }
      }
      const key = pose + opacity;
      if (key !== it.pose) {
        it.pose = key;
        it.grid.style.transform = pose; it.grid.style.transformOrigin = pose ? origin : ""; it.grid.style.opacity = opacity;
      }
      // Lines trail the flip a little; all of them are home exactly when the flip is.
      // (Below the screen p is 0 and above it 1, so off-screen entries are only written once.)
      const lk = p >= 1 ? "" : p.toFixed(3);
      if (lk !== it.linesPose) {
        it.linesPose = lk;
        it.lines.forEach((x, i) => {
          if (p >= 1) { x.style.opacity = ""; x.style.transform = ""; return; }
          const lag = Math.min(.4, i * .05), q = easeOut(clamp((p * 1.35 - .25 - lag) / (1.1 - lag)));
          x.style.opacity = q.toFixed(3); x.style.transform = q < 1 ? `translateY(${((1 - q) * 9).toFixed(1)}px)` : "";
        });
      }
    }
  }
  let ticking = false;
  const schedule = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } };
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  // Filters show and hide entries, which moves everything below them.
  document.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => setTimeout(schedule, 0)));
  update();
}
