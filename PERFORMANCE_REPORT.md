# Block Clash — PERFORMANCE_REPORT.md (Phase 5)

**Read this first:** every number below was measured in headless Chromium inside a 1-vCPU sandbox
(software rendering, 60 Hz, no GPU). It shows *what the code does* (how many animations, particles,
nodes) but it **cannot show real phone frame rates**. No on-device FPS, memory, battery or thermal
number exists yet. Section 5 says how to collect them.

## 1. What was added
- `src/utils/quality.ts`: three tiers (High / Balanced / Low), a device-hint starting guess, and an **auto** mode that measures real frame times and only steps *down* (never back up, so quality cannot flap mid-game). A manual choice always wins and is remembered (`localStorage.cb_quality`).
- Settings → Feel & Accessibility → **Graphics quality** (Auto / High / Balanced / Low).
- `src/components/PerfMeter.tsx`: developer frame-time readout, hidden by default (enable: `localStorage.setItem('cb_perf','1')`, reload).
- Sampling reuses the existing background-canvas loop (no extra `requestAnimationFrame` loop), runs only during gameplay and not while dragging, and switches itself off after four clean 120-frame windows.
- Gameplay rules never read the tier.

| Setting | High | Balanced | Low |
|---|---|---|---|
| Particles per effect (× base) | 1.0 | 0.6 | 0.3 |
| Live particle cap | 380 | 220 | 110 |
| Canvas pixel-ratio cap | 1.5 | 1.25 | 1.0 |
| Ambient dots behind the board | 24 | 12 | off |
| Ambient redraw | every 2nd frame | every 3rd | every 4th |
| Home dust particles | 38 | 18 | off |
| Map scenery animations (`.world-*`, path flow) | on | paused | paused |
| Locked-node float | on | paused | paused |
| Other node float, item pulses, tool idle animations, win rays | on | on | paused |
| Hero chip backdrop blur | on | on | off |

Particle counts per effect (from a unit test): confetti 76 / 46 / 23, boom 34 / 20 / 10.
The current-level node animation, hints and all gameplay feedback stay on in every tier.

## 2. Measured (sandbox, see caveat above)
**Running CSS animations** (`document.getAnimations()`):

| Screen | High | Balanced | Low |
|---|---|---|---|
| Level Map | 16 | 11 | 4 |
| Game board | 7 | 7 | 0 |

**Frame times** at 4× CPU throttle: median 16.7 ms in every tier on both screens (p95 16.7–33.3 ms, one 33 ms p95 on Balanced/Map). The sandbox is capped at 60 Hz and software-rendered, so it cannot separate the tiers: **no frame-time improvement is proven**. The animation counts are the only measured difference.

**Auto mode:** the sandbox reports 1 CPU core, so auto started on Balanced. With the CPU throttled 20× during a level it dropped to **Low within about 15 seconds** without any user action.

**Bundle (current build):** JS 510.95 kB (155.50 kB gzip), CSS 108.60 kB (23.07 kB gzip); inlined Android HTML ≈ 604 KB. JS grew ≈ 16 kB since the audit (economy, modifiers, quality).

## 3. Findings (static code reading + the measurements)
1. **The Level Map renders about 7,500 DOM elements** (7,457–7,496 depending on tier) — mostly SVG scenery. This is probably the heaviest thing on low-end phones and the tiers do not reduce it. Windowing the map (render only sections near the viewport) would help, but it is **not implemented** and needs device profiling to justify.
2. Animation-frame cleanup: the earlier "12 requestAnimationFrame vs 5 cancel" count was misleading. Re-checked: every *looping* use (`BackgroundCanvas`, `GameBoardView`, `LevelMap` scroll animation) cancels on unmount; the remaining calls are one-shot callbacks. No leak found.
3. The background canvas already capped DPR (1.5) and throttled ambient drawing; the tiers extend that.
4. 45 infinite CSS animations exist; 17 are decorative world scenery on the map.
5. `will-change` appears only 8 times; no change made.

## 4. Not done
- Map DOM windowing (finding 1).
- Any real-device measurement; memory/battery/thermal behaviour.
- A frame-time budget for the Flutter shell itself (only the web layer was examined).
- Tuning the tier thresholds (slow = median above 28 ms or p95 above 45 ms) on real hardware.

## 5. How to collect real device numbers
1. Build a profile/debug APK. WebView debugging is on in debug builds, so open `chrome://inspect` on a PC with the phone attached.
2. In the console run `localStorage.setItem('cb_perf','1')` and reload; play Level 24 (crates + ice) for a minute. The top of the screen shows tier, median ms, p95 ms and fps.
3. Repeat with Settings → Graphics quality set to High, Balanced and Low on a low-end phone and a 90/120 Hz phone. Record the median/p95 and whether frames drop while dragging.
4. Send those numbers back and the thresholds and tier contents can be tuned on evidence.
