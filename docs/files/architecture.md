# CelFrame Studio — Architecture Guidelines

**Document Version:** 1.1.0  
**Status:** Active  
**Author:** [FeithNoir](https://github.com/FeithNoir)

These guidelines describe how CelFrame Studio is structured, how data moves through the application, and which constraints every change must respect.

## 1. Product Shape

CelFrame Studio is a local-first, layer-based 2D animation and non-linear web video studio. The browser demo is the shipping runtime. Desktop/local mode is specified as a future SQLite workspace, not as a second UI.

The application is a single-page React 19 + Vite 8 client. There is no application server in the editing path. Persistence, compositing, audio mixing, and export all run in the browser.

## 2. Runtime Layers

| Layer | Responsibility | Primary modules |
| :--- | :--- | :--- |
| Shell | Theme, layout, history, playback clock, modal routing | `src/App.tsx`, `src/components/*` |
| Domain types | Project, clip, asset, export, and bundle contracts | `src/types/studio.ts` |
| Timeline math | Keyframes, easing, CSS preset mirroring, timecode | `src/engine/keyframeMath.ts` |
| Media security | Magic-byte validation, HTML/SVG sanitization | `src/engine/security.ts` |
| Persistence | IndexedDB metadata, OPFS/IndexedDB blobs, JSON/ZIP bundles | `src/engine/storageAdapter.ts` |
| Audio | Decode, waveform peaks, loop/fade playback, offline mix, headroom | `src/engine/audioEngine.ts`, `src/engine/audioMastering.ts` |
| Compositor / export | Deterministic frame render, WebCodecs, GIF, PNG, fallback | `src/engine/exporter.ts` |
| Automation | Zod-validated MCP-style tools and resource reads | `src/engine/mcpBridge.ts` |

UI components never write blobs directly. They call `storageEngine` or engine helpers and then update React state.

## 3. Project Graph

A project is a timed composition:

- Canvas: `width`, `height`, `fps`, `durationMs`, background, optional transparency.
- Tracks: background, character, subtitle, overlay, audio. Visual tracks use `zIndex`. Audio tracks sit at the bottom of the timeline.
- Clips: timed instances with in/out points, a base transform, optional keyframes, optional subtitle/HTML payloads, and optional audio loop/fade fields.
- Assets: imported or built-in media records. Binary payloads live in OPFS when available, otherwise in the IndexedDB blob store.

The playhead is the single clock. Preview interpolation, audio scheduling, and export all evaluate clip state at an absolute project time in milliseconds.

## 4. Local-First Storage

### Web demo mode

1. `storageEngine.init()` opens IndexedDB `celframe_studio_v1`.
2. If the Origin Private File System is available, binaries are written under `celframe_assets/`.
3. Asset metadata is stored without ephemeral `blob:` URLs, except for built-in static assets.
4. On load, blobs are rehydrated into object URLs. Missing binaries set `asset.missing = true`.
5. If IndexedDB cannot open, the demo keeps the starter scene in memory, shows a Media Bin notice, and skips persistence until the tab reloads.
6. Unknown demo URLs render `src/shared/NotFoundPage.tsx`. Vercel rewrites those paths to `index.html`; `public/404.html` covers a static miss.

### Portable exchange

- `.celframe.json` schema `1.1.0` remains readable for `1.0.0` bundles.
- Inline Base64 embedding is capped at **4 MiB** per asset.
- Assets above that threshold are never dropped silently. Export presents a choice: external references, audio compression, or a self-contained `.zip`.
- ZIP archives store `project.celframe.json` plus `assets/<id>_<filename>` entries.
- Import marks any asset without binary data as **Missing Asset** and exposes **Relink File...**.

### Desktop / local mode (specified, not required for the web demo)

SQLite in WAL mode with `PRAGMA foreign_keys = ON`, relative workspace paths, and SHA-256 deduplication. The SQL contract is published in the MCP modal and `mcpBridge.ts`.

## 5. Media Ingress

Every imported file is classified by magic bytes, not by extension alone.

- Images, GIF, SVG, video, fonts, subtitles, and audio are accepted after signature checks.
- ISO BMFF `ftyp` brands `M4A `, `M4B `, and `M4P ` are audio. `.m4a` / `audio/mp4` hints also classify as audio.
- SVG and HTML overlays pass through a DOMPurify allowlist.
- Project JSON dropped on the Media Bin is detected and routed to the project loader instead of being rejected as unknown media.
- File size is capped at 250 MB in browser mode. SVG/text assets are capped at 5 MB.

## 6. Playback and Audio

`TimelineAudioEngine` schedules decoded buffers against the playhead.

- Audio clips may loop to the sequence end or for a fixed loop count.
- Fade-in, fade-out, and loop crossfade values shape clip gain.
- Dialogue ducking remains keyframe-driven through the `volume` transform channel.
- Preview and export both apply master headroom targeting approximately **-1.0 dBTP**.

The visual playhead updates on `requestAnimationFrame`. React state is committed at roughly 60 Hz with a 16 ms gate so inspector and timeline stay truthful without redundant renders.

## 7. Deterministic Export

Export is frame-accurate, not a screen recording of the live preview.

1. Fonts and required visual assets are loaded into a media cache.
2. Each frame is composited onto an `OffscreenCanvas` when the browser supports it.
3. WebM uses WebCodecs `VideoEncoder` (VP9, then VP8) and `AudioEncoder` (Opus) through `webm-muxer`.
4. GIF encoding can run palette quantization in a worker.
5. PNG export writes the current playhead frame.
6. Completed files download automatically. A **Download Again** link remains available.

If WebCodecs is missing, export stops and asks for confirmation before the `MediaRecorder` fallback. The fallback attaches a mixed audio track whenever the browser can capture one. A video-only fallback is labeled as such.

Default export resolution matches the project canvas. Draft 720p remains available and is badged as a draft when it differs from the composition size.

Long renders yield to the main thread between frames so the UI can paint progress.

## 8. MCP Automation Surface

The studio exposes an in-process MCP-style bridge for agents:

- Resources: current project graph, asset catalog, CSS animation presets.
- Tools: `timeline_add_layer`, `timeline_set_keyframes`, `subtitle_batch_import`.
- Every tool payload is Zod-validated before it mutates project state.

A future network MCP server must stay loopback-only (`127.0.0.1`) or `stdio`, require a session bearer token, and confirm destructive actions.

## 9. Security Gates

- Content Security Policy blocks unauthorized third-party scripts.
- HTML/CSS/SVG overlays are sanitized before mount or rasterization.
- Magic-byte validation includes `.m4a` `ftyp` parsing.
- Bundle import validates the portable schema with Zod.
- Object URLs stay same-origin (`blob:` / `data:`).

## 10. Performance Rules

- Keep compositing deterministic and cache decoded media for the duration of a render.
- Prefer OPFS for large binaries instead of Base64 in JSON.
- Virtualize timeline clips horizontally for long sequences.
- Yield during export; do not block the UI thread for the full frame loop.
- Load WebM/GIF codecs and the MCP bridge on demand so the workstation shell stays interactive at startup.
- Reuse workers and audio buffers instead of reallocating them per frame or per play event.
- Persist projects with a short debounce; do not write IndexedDB on every pointer move beyond the existing history policy.

## 11. Change Checklist

Before merging a studio change:

1. Import a project JSON from the Media Bin and confirm the redirect/prompt.
2. Export and re-import a bundle that contains a `> 4 MiB` asset; confirm the warning and relink flow.
3. Load a custom duration such as 101 s and confirm the timeline shows `1m 41s`.
4. Export at the project canvas size with looped BGM and confirm audio is present and not hard-clipped.
5. Confirm WebCodecs fallback asks before rendering.
6. Check phone, tablet, and desktop layouts, including 44 px transport targets on small screens.
7. Confirm light and dark themes keep the 60-30-10 token roles.
