/**
 * Scroll benchmark for the home page (see docs/timeline-design-log.md, "Measuring").
 *
 *   npx astro dev            # in another terminal
 *   node scripts/perf-scroll.mjs [label]
 *   CSS=".entry-fog{display:none!important}" node scripts/perf-scroll.mjs no-fog   # hide one effect to see its cost
 *   URL=http://localhost:4321/ node scripts/perf-scroll.mjs                          # another page or port
 *
 * Drives headless Chrome over the DevTools protocol (no dependencies: Node 22+ has fetch and WebSocket), scrolls
 * 14px per frame for 6s, and prints frame times, main-thread metrics and traced paint/raster/layer time in ms.
 * Headless has no GPU, so treat numbers as relative (before vs after, or with vs without an effect), not absolute.
 * The dev toolbar adds some layout reads of its own; a preview build (npm run build && npx astro preview) avoids them.
 */
import { spawn } from "node:child_process";
const port = 9333 + Math.floor(Math.random() * 500), label = process.argv[2] || "run";
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--remote-debugging-port=${port}`, "--window-size=1400,900", "--user-data-dir=" + process.env.TMPDIR + "cdp" + port, "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets; for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(100); } }
const ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = {};
const events = []; let traceDone;
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === "Tracing.dataCollected") events.push(...m.params.value); if (m.method === "Tracing.tracingComplete") traceDone(); if (m.id && pending[m.id]) { pending[m.id](m.result); delete pending[m.id]; } };
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
await send("Performance.enable"); await send("Page.enable"); await send("Runtime.enable");
await send("Page.navigate", { url: process.env.URL || "http://localhost:4321/" });
await sleep(3500);
if (process.env.CSS) await send("Runtime.evaluate", { expression: `document.head.insertAdjacentHTML("beforeend", "<style>" + ${JSON.stringify(process.env.CSS ?? "")} + "</style>")` });
await sleep(300);
const m0 = Object.fromEntries((await send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
await send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,cc,viz", transferMode: "ReportEvents" });
const res = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `new Promise(done => {
  const times = []; let last = performance.now(), t0 = last, dir = 1; const MAX = document.documentElement.scrollHeight - innerHeight - 50;
  const step = t => { times.push(t - last); last = t;
    if (scrollY > MAX) dir = -1;
    scrollBy(0, 14 * dir);
    if (t - t0 < 6000) requestAnimationFrame(step); else done(times.slice(2)); };
  requestAnimationFrame(step); })` });
const m1 = Object.fromEntries((await send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
const tdone = new Promise(r => traceDone = r); await send("Tracing.end"); await tdone;
const sum = {}; for (const ev of events) if (ev.ph === "X" && ev.dur) sum[ev.name] = (sum[ev.name] || 0) + ev.dur / 1000;
const pick = ["Paint", "PaintImage", "RasterTask", "Layerize", "UpdateLayerTree", "PrePaint", "Commit", "Layout", "UpdateLayoutTree"];
const f = res.result.value.sort((a, b) => a - b), n = f.length;
const d = k => (m1[k] - m0[k]);
console.log(label.padEnd(10), `frames ${n}`, `p50 ${f[n >> 1].toFixed(1)}ms`, `p95 ${f[Math.floor(n * .95)].toFixed(1)}ms`, `>25ms ${f.filter(x => x > 25).length}`,
  `| layouts ${d("LayoutCount")} ${(d("LayoutDuration") * 1000).toFixed(0)}ms`, `styles ${d("RecalcStyleCount")} ${(d("RecalcStyleDuration") * 1000).toFixed(0)}ms`, `script ${(d("ScriptDuration") * 1000).toFixed(0)}ms`, `task ${(d("TaskDuration") * 1000).toFixed(0)}ms`);
console.log("           " + pick.map(k => `${k} ${(sum[k] || 0).toFixed(0)}`).join("  "));
ws.close(); chrome.kill();
