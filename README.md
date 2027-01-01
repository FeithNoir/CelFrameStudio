<div align="center">

# CelFrame Studio

**Local-first layer animation and web video studio**

[![License: MIT](https://img.shields.io/badge/License-MIT-FF6B35.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-38BDF8.svg)](https://react.dev/)
[![Vite 8](https://img.shields.io/badge/Vite-8-646CFF.svg)](https://vitejs.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6.svg)](https://www.typescriptlang.org/)
[![Author](https://img.shields.io/badge/Author-FeithNoir-141619.svg)](https://github.com/FeithNoir)

Compose anime-style scenes, subtitles, keyframes, effects, and mixed audio in the browser.  
Export deterministic WebM, GIF, or PNG without sending the project to a server.

[Features](#features) · [Quick start](#quick-start) · [Workflow](#workflow) · [Architecture](#architecture) · [Screenshots](#screenshots)

</div>

---

## Overview

CelFrame Studio is a browser workstation for 2D layer animation and non-linear editing. A project is a timed graph of tracks, clips, assets, and keyframes. Preview, playback, and export all evaluate that graph at the same millisecond clock, so what you scrub on the stage is what the compositor writes to disk.

The shipping runtime is local-first:

- Project metadata lives in **IndexedDB**
- Binary media lives in the **Origin Private File System** when the browser provides it
- Portable exchange uses **`.celframe.json`** and self-contained **`.zip`** archives

> Built and maintained by [FeithNoir](https://github.com/FeithNoir).

![CelFrame Studio dark workstation](docs/screenshots/workstation-dark.png)

---

## Features

| Area | What you get |
| :--- | :--- |
| **Stage** | 16:9, 9:16, and 1:1 canvases, drag-to-place clips, safe guides, light/dark themes |
| **Media Bin** | Collapsible groups, drag-and-drop assignment, keyboard reorder, non-destructive group delete |
| **Timeline** | Multi-track editing, snap, zoom, **Fit Sequence**, merge contiguous clips, collapse pose sequences, truthful custom durations such as `1m 41s` |
| **Characters** | Framing presets, optional lower-third nameplates, and timed pose sequences |
| **Effects** | Impact titles, fire sweep with text anchors, particles, perspective floors, backdrops, extruded 3D emblems, wrapping parchment cards, labeled ornaments, and fight HUDs with 9:16 safe margins |
| **Audio** | Waveforms, dialogue ducking, loop-to-sequence-end, fades, and **-1 dBTP** headroom |
| **Subtitles** | Anime-styled cues, SRT/VTT import, custom fonts |
| **Export** | WebCodecs WebM (VP9/VP8 + Opus) or MP4 (H.264 + AAC), GIF, PNG frame, PNG sequence; range, segments, cancel, automatic download |
| **Storage** | OPFS + IndexedDB, JSON bundles `1.2.0`, ZIP workspaces, missing-asset relink |
| **Safety** | Magic-byte validation including `.m4a`, DOMPurify overlays, CSP |
| **Automation** | In-process MCP-style tools with Zod validation |

---

## Quick start

**Requirements:** Node.js 20+ and a Chromium-based browser with WebCodecs for the fastest WebM path.

```bash
git clone https://github.com/FeithNoir/CelFrameStudio.git
cd CelFrameStudio
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The starter scene **Episode 01 — Golden Hour Classroom** loads automatically.

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start the Vite workstation on port 3000 |
| `npm run build` | Produce a production bundle in `dist/` |
| `npm run preview` | Serve the production bundle |
| `npm run lint` | Typecheck with `tsc --noEmit` |

### Vercel demo

`vercel.json` builds the Vite app into `dist/` and rewrites unknown paths to `index.html`. `/` opens the workstation. Any other path renders the 404 page in `src/shared/NotFoundPage.tsx`. If the host serves a static miss instead, `public/404.html` is the same recovery screen.

The demo stays usable when a browser blocks IndexedDB: the starter scene loads in memory and the Media Bin shows a notice. OPFS still falls back to IndexedDB blobs when the private file system is missing. WebM export keeps the existing MediaRecorder confirmation path when WebCodecs is unavailable. GIF and PNG remain available on those browsers.

---

## Workflow

1. **Import media** into the Media & Font Bin. Images, SVG, video, audio (including `.m4a`), fonts, and subtitles are accepted after signature checks. Organize files into collapsible groups.
2. **Insert clips** at the playhead, then trim, split, or keyframe them on the timeline.
3. **Add effects** from the Media Bin. Preview and export share the same `renderEffect()` compositor, including seeded particles, lazy-loaded 3D emblems, and portrait-aware type and framing.
4. **Frame characters** with Full Body, Half Body, or Bust presets, and optionally add a nameplate.
5. **Mix audio**. Loop background music to the sequence end, set fades, and keep dialogue on its own track.
6. **Export** at the project canvas size. Choose WebM, MP4, GIF, or a PNG sequence; export a time range or 15/30 s parts; cancel a running render. Draft 720p remains available and is labeled as a draft.

<details>
<summary><strong>Keyboard shortcuts</strong></summary>

| Key | Action |
| :--- | :--- |
| `Space` | Play / pause |
| `←` / `→` | Step one frame |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` | Redo |

</details>

<details>
<summary><strong>Project files and large assets</strong></summary>

Inline JSON embedding stops at **4 MiB** per asset. If a bundle contains larger media, CelFrame Studio asks before export and offers:

- external asset references
- audio compression where the browser can encode it
- a self-contained `.zip` workspace

If a reopened project is missing binaries, the Media Bin and timeline badge the clip as **Missing Asset** and expose **Relink File...**.

Dropping a `.celframe.json` file on the Media Bin does not fail as unknown media. The studio offers to open it in the project loader.

</details>

---

## Screenshots

### Daylight theme

![Daylight DORFic workstation](docs/screenshots/daylight-theme.png)

### Character framing and nameplate

![Full-body framing with lower-third nameplate](docs/screenshots/framing-nameplate.png)

### Export

Default resolution follows the project canvas. Progress follows encoded frames, not only frames submitted to the encoder. Completed renders download automatically; **Download Again** stays available. **Cancel Export** stops a running render.

![Completed PNG export](docs/screenshots/export-complete.png)

### Portable storage

![Project JSON and ZIP modal](docs/screenshots/project-json-modal.png)

### Tablet and phone

| Tablet | Phone stage | Phone timeline |
| :---: | :---: | :---: |
| ![Tablet layout](docs/screenshots/tablet-layout.png) | ![Mobile stage](docs/screenshots/mobile-stage.png) | ![Mobile timeline](docs/screenshots/mobile-timeline.png) |

| Phone assets | Phone inspector |
| :---: | :---: |
| ![Mobile assets](docs/screenshots/mobile-assets.png) | ![Mobile inspector](docs/screenshots/mobile-inspector.png) |

---

## Architecture

```mermaid
flowchart LR
  UI[React workstation] --> Engine[Timeline and keyframe math]
  UI --> Storage[IndexedDB + OPFS]
  Engine --> Audio[Web Audio mix and limiter]
  Engine --> Export[OffscreenCanvas compositor]
  Export --> WebM[WebCodecs VP9/VP8 + Opus]
  Export --> MP4[WebCodecs H.264 + AAC]
  Export --> GIF[gifenc worker]
  Export --> PNG[PNG frame or sequence]
  Storage --> Bundle[.celframe.json / .zip]
```

| Path | Role |
| :--- | :--- |
| `src/pages/studio/studio.page.tsx` | Shell, history, playback clock, import routing |
| `src/pages/studio/components/` | Stage, timeline, inspector, grouped media bin, modals |
| `src/core/models/` | Project, clip, effect, asset-group, and export contracts |
| `src/core/entities/` | Starter project, tracks, clips, and asset-group factories |
| `src/core/effects/` | Shared `renderEffect()` registry for preview and export |
| `src/core/effects/effect-params.ts` | Per-effect param defaults, clamps, and import sanitization |
| `src/core/services/storage.service.ts` | Persistence, JSON/ZIP bundles `1.2.0`, relink |
| `src/core/services/exporter.service.ts` | Deterministic render and download; codecs load when an export starts |
| `src/core/services/audio.service.ts` | Playback, looping, offline mix |
| `src/core/services/security.service.ts` | Magic bytes, `.m4a` brands, sanitization |
| `src/shared/NotFoundPage.tsx` | Demo 404 recovery screen |
| `docs/files/architecture.md` | Runtime contracts and change checklist |
| `docs/files/design.md` | DORFic tokens, layout, and accessibility floor |

The UI is mobile-first: stacked panes below 768 px, split stage/timeline on tablet, and the full three-column desk from 1024 px.

---

## Design system

CelFrame Studio uses a DORFic 60-30-10 palette.

| Role | Light | Dark |
| :--- | :--- | :--- |
| Canvas | `#F4F3EF` | `#141619` |
| Surfaces | `#E6E4DD` | `#1E2126` |
| Accent | `#FF5A1F` / `#0066FF` | `#FF6B35` / `#38BDF8` |

Layout spacing uses flex/grid `gap` and padding. Timecode is tabular and monospaced.

---

## Security notes

- Uploaded files are classified by magic bytes, not by extension alone
- `.m4a` files with ISO BMFF `ftyp` brands such as `M4A ` are treated as audio
- HTML and SVG overlays pass through a DOMPurify allowlist
- A Content Security Policy blocks unauthorized third-party scripts

---

## License

Released under the [MIT License](LICENSE).  
Copyright © 2026 [FeithNoir](https://github.com/FeithNoir).
