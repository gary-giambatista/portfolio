# Home timeline: design log

A record of the visual experiments on the home page's vertical timeline: what was tried, what shipped, what was
set aside and why, where each piece lives, and the performance problems found and fixed along the way. Read this
before adding another effect to the timeline.

Started 2026-12-01 on the branch `timeline-card-entrance`.

## Guiding principle

The timeline should feel effortless. Effects belong where they react to what the reader does (scrolling,
stopping, reaching a moment in time) and stay still otherwise. Anything that loops or runs all the time, or
stacks a texture on top of another texture, reads as trying too hard. That is why the tip smoke was retired, and
why the smoke behind the active entry was moved off it.

## What shipped

| Effect | What it does | Where it lives |
|---|---|---|
| **File-flip entrances** | Each entry's content is hinged at its top and swings flat (rotateX from -82°) as it scrolls up the screen. Its lines trail a beat behind (stagger). Leaving the top, it tips back and fades. Scroll-scrubbed: the pose is a pure function of scroll position, so J/K, the ruler and ⌘K land in the right pose. Entries already on screen at load start flat. The flip completes over 42% × 1.8 of the viewport (the prototype's "1800ms" setting). Entries stay borderless. | `src/lib/home/entrance.ts`: the pose math is the pure, exported `entrancePose` and `lineReveal`; `initEntrances` applies them. Called from `src/pages/index.astro`. |
| **Cloud veil (fog)** | Cloud covers entries outside the reading area and lifts as they arrive. Arriving from below, it thins and sinks downward as the entry flips flat, and is gone exactly when the flip lands. Leaving the top, it settles down onto the entry from above. It only ever moves downward, and drifts sideways while it covers an entry. | `entrance.ts` (`entrancePose`, `paintClouds`); `src/styles/fog.css` (shared with the blog demo) |
| **Ink drop** | When you stop scrolling (0.7s), a bead of ink swells under the ink tip (2.2s). Its neck stretches, and it falls in slow motion (up to 2.6s) to the next date dot, splashes and sends out one ripple ring. After the last dot it falls into the pool at the end of the spine. Scrolling while it forms draws it back into the tip. Passing a dot while scrolling also ripples that dot. Nothing loops. | `src/lib/home/spine.ts` (`scheduleDrop`, `formDrop`, `fall`, `ripple`); `.ink-drop`, `.node-ripple` in `home.css` |
| **Active badge** | Projects marked `ongoing` carry an "Active" pill: neutral with a green dot and indigo feathers (an all-green version was too strong). When its entry becomes current, the pill opens to show yagasuri (arrow feathers) drifting right; it closes again when you move on. The drift is the one deliberate loop, chosen by Gary on 2026-12-15: it is small, slow (11px every 2.4s), and paused unless the entry is current and the badge is on screen. | `.active-badge`, `.feathers` in `home.css`; `yagasuri` in `src/lib/patterns.ts`; the on-screen check in `src/lib/home/timeline.ts` |

The first three are off when the reader asks for reduced motion. The
badge still opens, without motion.

### Fog settings (tuned by eye)

- Light mode: cloud `#6F757D` at .26 over a paper veil at 82%.
- Dark mode: cloud `#D9DCE0` at .13 over a veil at 86%.
- Plain alpha, no blend modes (they were dropped for speed in `74ad9b2`; gray on flat paper looks the same).
- The veil and clouds sit inside a CSS mask (two linear gradients intersected) that softens every edge.
- Clouds drift sideways on 26s and 34s cycles, and only while the fog is visible.
- The cloud images are painted once per theme with the ink library's `buildWash` and shared by every entry as CSS
  backgrounds (`--cloud-1`, `--cloud-2` on `.timeline`), so twenty entries cost two images, not twenty canvases.

## Tried and set aside

### Prototypes (on hold)

These live in `prototype/`, which is gitignored and exists only on the original machine. Each is a standalone
page built with `node_modules/.bin/esbuild main.ts --bundle --format=iife --target=es2020 --outfile=main.js`, with
`data.json` exported from the timeline content by `npx tsx prototype/<name>/export-data.ts`.

- **`prototype/ink-timeline/`**: a meandering brush-stroke spine with drips at each checkpoint, plus the first
  spiral index. Answered the first question (a 3D Three.js spiral was judged too heavy; a 2D brush stroke and a
  spiral index fit the site better). On hold.
- **`prototype/spiral-nav/`**: a time-helix navigation dock in the left gutter (one turn per year, entries as
  arcs), with a toggle against the sticky ruler. Loved for its uniqueness, but the ruler stays unless the spiral is
  clearly better. On hold.
- **`prototype/card-entrance/`**: every entrance style (including the "riffle", like a bill counter), every timing
  mode, and the highlight and tint options below. The shipped entrance settings came from here.

### Highlights and smoke

| Tried | Outcome |
|---|---|
| Highlight behind the active entry: several styles, **lit smoke** chosen | Ported (commit `363801e`), then removed: the smoke plus the active entry's pattern wash was too cluttered. |
| Smoke tints: warm cream-gold | Rejected: "looks like a smudge of dirt on a clean canvas". |
| Smoke tints: pale indigo; Seiji, Fuji, Sakura, Gin, Ai | Better, but not right. |
| Smoke tints: **Kumo** (neutral gray smoke lit white) | Chosen. Its colors live on in the fog. |
| Smoke at the ink tip, rising along the spine (`46b493d` to `62c5375`) | Retired for the ink drop: always moving, so it felt distracting. The last version is at `62c5375` if it's ever wanted again. |
| Light rays from clouds | Not built: a second atmospheric effect would compete with the fog, and the light shafts in the lit smoke looked like hard stripes until blurred heavily. |
| Fabric patterns soaking into the spine | Not built: the entry headers already use the patterns, and pattern plus effect read as clutter before. Still a possible later idea. |

### Fog variant that was reverted

During the performance pass, the fog's CSS mask was replaced by soft edges painted into its images and a painted
veil image. It measured no faster in Chrome, and the original look was preferred, so the original fog was
restored. Keep the mask.

## On the blog

"How this site is built" has a section on all this ("Entries that turn like pages") with a live demo,
`src/components/blog/FogDemo.astro`: mini entries in a scroll box running the real `entrancePose` and
`paintClouds`, with Flip and Cloud toggles. If the flip or fog math changes, the demo follows automatically.

## Performance

### Measuring

`scripts/perf-scroll.mjs` scrolls the home page in headless Chrome for 6 seconds and prints frame times,
main-thread costs (layouts, style recalculations, script) and traced paint, raster and layer time. It needs no
dependencies. Usage is in the file's header. To find what an effect costs, hide it with the `CSS` variable and
compare.

Headless Chrome has no GPU and freezes CSS animations in screenshots, so:

- compare runs with each other rather than reading the numbers as absolute;
- check motion and smoothness on a real phone (the dev server is reachable on the LAN with `npx astro dev --host`).

### Problems found and fixed

| Problem | Fix | Where |
|---|---|---|
| The tip smoke followed the dot with a CSS transition that every scroll event restarted, so it stuttered. | Moved in the same frame as the dot (no trailing). Retired since. | `spine.ts` |
| Smoke used `mix-blend-mode` and CSS masks on layers that animated every frame, so the browser recomposited the page behind them each frame. | Plain alpha (within a shade of the blend for gray on flat paper), with edges baked into the canvas pixels. Retired since. | `spine.ts`, `home.css` |
| The smoke puff forced a layout mid-scroll (`offsetWidth` to restart a CSS animation). | Web Animations API instead. The ink drop uses it throughout. | `spine.ts` |
| Scroll handlers measured the page and wrote styles in alternating order, forcing extra style and layout work several times per frame. The spine and flights handlers also ran on every raw scroll event rather than once per frame. | All scroll work runs once per frame (`requestAnimationFrame`). Positions (the timeline's page offset, scroll range, date dots, entry tops and heights, flight bands) are measured only when layout changes (resize, `ResizeObserver` on the body and timeline, filters, fonts). Each frame now only writes. Script time roughly halved and style recalculations dropped by a third. Our code now makes no layout reads while scrolling. | `spine.ts` (`measure`, `spineNodes`), `timeline.ts` (`syncToScroll`), `entrance.ts` (`measure`), `flights.ts` (`measureFlights`) |
| The spine was revealed by changing a CSS mask on a very tall canvas every frame, so it was repainted constantly. | Two opposing translations reveal it instead: the clip box rides up so its bottom (with a fixed 26px wet fade) sits at the tip, and the canvas inside rides down by the same amount. The compositor moves both, and nothing is repainted. | `spine.ts` (`.spine-clip`), `home.css` |
| Flight bands redrew every frame even when parked at either end. | Skipped when their progress hasn't changed. | `flights.ts` |

The blog's `ScrollDemo` still uses the mask reveal (`src/lib/spine-mask.ts`). It's a small demo, so it was left
alone.

### Rules of thumb for the next effect

- In a scroll handler, never read layout (`getBoundingClientRect`, `offsetWidth`, `scrollHeight`,
  `getComputedStyle`). Measure when layout changes and cache the result.
- Run scroll work in `requestAnimationFrame`, once per frame.
- Animate only `transform` and `opacity`. Changing a mask, a gradient or a size every frame means repainting.
- Prefer the Web Animations API to restarting CSS animations by toggling classes.
- Don't move an element with a CSS transition that every scroll event restarts.
- Don't loop animations on elements that are off screen or invisible. Pause them, as the fog does with
  `.entry-fog:not(.on)`.
- Paint generated textures once per size and theme, and share them.
