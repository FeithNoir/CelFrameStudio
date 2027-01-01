# CelFrame Studio — Architecture Guidelines

**Document Version:** 1.2.0  
**Status:** Active  
**Author:** [FeithNoir](https://github.com/FeithNoir)

These guidelines describe how CelFrame Studio is structured, how data moves through the application, and which constraints every change must respect.

## 1. Product Shape

CelFrame Studio is a local-first, layer-based 2D animation and non-linear web video studio. The browser demo is the shipping runtime. Desktop/local mode is specified as a future SQLite workspace, not as a second UI.

The application is a single-page React 19 + Vite 8 client. There is no application server in the editing path. Persistence, compositing, audio mixing, and export all run in the browser.

## 2. Runtime Layers

| Layer | Responsibility | Primary modules |
| :--- | :--- | :--- |
| Shell | Theme, layout, history, playback clock, modal routing | `src/pages/studio/studio.page.tsx`, `src/pages/studio/components/*` |
| Domain models | Project, clip, effect, asset-group, export, and bundle contracts | `src/core/models/*` |
| Entities | Default project, tracks, clips, and starter asset groups | `src/core/entities/*` |
| Timeline math | Keyframes, easing, CSS preset mirroring, timecode | `src/core/services/keyframe.service.ts` |
| Effects | Shared Canvas/WebGL compositor used by preview and export | `src/core/effects/effect-renderer.ts`, `src/core/effects/effect-registry.ts`, `src/core/effects/effect-params.ts` |
| Media security | Magic-byte validation, HTML/SVG sanitization | `src/core/services/security.service.ts` |
| Persistence | IndexedDB metadata, OPFS/IndexedDB blobs, JSON/ZIP bundles | `src/core/services/storage.service.ts` |
| Audio | Decode, waveform peaks, loop/fade playback, offline mix, headroom | `src/core/services/audio.service.ts`, `src/core/services/audio-mastering.service.ts` |
| Compositor / export | Deterministic frame render, WebCodecs, GIF, PNG, fallback | `src/core/services/exporter.service.ts` |
| Automation | Zod-validated MCP-style tools and resource reads | `src/core/services/mcp-bridge.service.ts` |
| Shared helpers | Seeded PRNG, easing, time formatting, drag MIME types | `src/shared/media/*`, `src/shared/utils/*` |

UI components never write blobs directly. They call `storageEngine` or service helpers and then update React state.

Path aliases: `@core/*`, `@shared/*`, `@pages/*`.

## 3. Project Graph

A project is a timed composition:

- Canvas: `width`, `height`, `fps`, `durationMs`, background, optional transparency.
- Tracks: background, character, subtitle, overlay, audio. Visual tracks use `zIndex`. Audio tracks sit at the bottom of the timeline.
- Clips: timed instances with in/out points, a base transform, optional keyframes, optional subtitle/HTML payloads, optional audio loop/fade fields, optional `poseKeys` for character image sequences, and optional `effect` specs when `kind` is `effect`.
- Assets: imported or built-in media records. Binary payloads live in OPFS when available, otherwise in the IndexedDB blob store. Optional `groupId` assigns the asset to a Media Bin group.
- Groups: `{id, name, collapsed, order}` stored on the project. Deleting a group returns its assets to Ungrouped and never deletes media.

The playhead is the single clock. Preview interpolation, audio scheduling, and export all evaluate clip state at an absolute project time in milliseconds.

Effect clips map time as `localMs = projectTime - startTimeMs + inPointMs`. Stretching clip duration scales the animation.

## 4. Local-First Storage

### Web demo mode

1. `storageEngine.init()` opens IndexedDB `celframe_studio_v1`.
2. If the Origin Private File System is available, binaries are written under `celframe_assets/`.
3. Asset metadata is stored without ephemeral `blob:` URLs, except for built-in static assets.
4. On load, blobs are rehydrated into object URLs. Missing binaries set `asset.missing = true`.
5. If IndexedDB cannot open, the demo keeps the starter scene in memory, shows a Media Bin notice, and skips persistence until the tab reloads.
6. Unknown demo URLs render `src/shared/NotFoundPage.tsx`. Vercel rewrites those paths to `index.html`; `public/404.html` covers a static miss.

### Portable exchange

- `.celframe.json` schema `1.2.0` remains readable for `1.0.0` and `1.1.0` bundles.
- Inline Base64 embedding is capped at **4 MiB** per asset.
- Assets above that threshold are never dropped silently. Export presents a choice: external references, audio compression, or a self-contained `.zip`.
- ZIP archives store `project.celframe.json` plus `assets/<id>_<filename>` entries.
- Import marks any asset without binary data as **Missing Asset** and exposes **Relink File...**.
- Zod schemas retain `groups`, `asset.groupId`, `Clip.effect`, effect `inPointMs`, and optional `poseKeys` so those fields survive save, export, and import.
- Track flags `muted`, `solo`, `locked`, and `visible` default on import when omitted. `cssPresetDurationMs` defaults to 400 ms and `0` is accepted for clips with no CSS preset or for audio, then normalized.
- Import errors name the clip or track and the expected correction instead of dumping raw Zod JSON.
- `sanitizeEffectSpec()` drops unknown effect params, clamps numeric ranges, and restores registry defaults on load, JSON import, and ZIP import. Invalid booleans keep the effect default instead of collapsing to `false`.

### Desktop / local mode (specified, not required for the web demo)

SQLite in WAL mode with `PRAGMA foreign_keys = ON`, relative workspace paths, and SHA-256 deduplication. The SQL contract is published in the MCP modal and `mcp-bridge.service.ts`.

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
- If an audio clip cannot be fetched or decoded, export continues and surfaces a warning that names the skipped clip.

The visual playhead updates on `requestAnimationFrame`. React state is committed at roughly 60 Hz with a 16 ms gate so inspector and timeline stay truthful without redundant renders.

## 7. Effects and Deterministic Export

Preview (`StageViewport`) and export (`exporter.service.ts`) both draw `effect` clips through `renderEffect()`. Particle and shader noise uses the seeded mulberry32 PRNG from `EffectSpec.seed`. `Math.random()` is reserved for non-visual identifiers.

Supported effect kinds: `title-impact`, `title-fire-sweep`, `fx-particles`, `fx-floor-shader`, `fx-backdrop`, `emblem-3d`, `card-parchment`, `ornament-parchment`, `overlay-fight-hud`.

Effect drawing is canvas-aware. Type size uses `effectTypeSize()` so 9:16 titles stay readable. `title-impact` slam keeps the scaled string inside the frame. `title-fire-sweep` honors `transparentBackground`, uses a lighter additive sweep when the background is transparent, and exposes a Top / Center / Bottom text anchor. `overlay-fight-hud` defaults to a 9:16 safe top inset. `card-parchment` wraps body copy. `ornament-parchment` banners read an editable `label`. `fx-floor-shader` can draw a perspective floor. `emblem-3d` pulls the camera back on portrait canvases and extrudes a solid mesh instead of stacked planes.

Three.js loads through dynamic `import('three')` only when a 3D emblem is drawn. Preview and export reuse one WebGL renderer and call `dispose()` / `forceContextLoss()` when the last 3D clip leaves the project or a render finishes.

Export is frame-accurate, not a screen recording of the live preview.

1. Fonts and required visual assets are loaded into a media cache, including `effect.sourceAssetId`.
2. Each frame is composited onto an `OffscreenCanvas` when the browser supports it.
3. WebM uses WebCodecs `VideoEncoder` (selectable VP9/VP8, preferring hardware) and `AudioEncoder` (Opus) through `webm-muxer` `StreamTarget`. Audio and video are encoded in timestamp order. The encoder waits while `encodeQueueSize` exceeds 6. Encoder callback errors reject the export instead of throwing outside the render `try/catch`.
4. MP4 uses WebCodecs H.264 (`avc` format) and AAC when the browser supports them. If H.264 or AAC is unavailable, export stops and suggests WebM, GIF, or a PNG sequence.
5. GIF encoding can run palette quantization in a worker.
6. PNG export writes the current playhead frame, or a ZIP of every frame in the selected range.
7. Export can cover a time range, split WebM/MP4 into 15 s or 30 s parts, and cancel through an `AbortSignal`. Progress reports encoded frames and a distinct finalizing phase. A stall longer than 45 seconds fails with a recoverable error.
8. Static image filters are cached for the duration of a render. The compositor reuses one track map for the export session.
9. Completed files download automatically. A **Download Again** link remains available.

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

- Keep compositing deterministic and cache decoded media and static filtered sprites for the duration of a render.
- Bound WebCodecs encode queues; do not submit thousands of uncompressed frames ahead of the encoder.
- Prefer OPFS for large binaries instead of Base64 in JSON.
- Virtualize timeline clips horizontally for long sequences.
- Yield during export; do not block the UI thread for the full frame loop.
- Load the studio page, WebM/GIF codecs, the MCP bridge, and Three.js on demand so the workstation shell stays interactive at startup.
- Keep the production entry chunk small by splitting React, icons, and Zod; Three.js remains a lazy chunk.
- Reuse one effect scratch canvas, one WebGL renderer, workers, and audio buffers instead of reallocating them per frame or per play event.
- Persist projects with a short debounce; do not write IndexedDB on every pointer move beyond the existing history policy.

## 11. Change Checklist

Before merging a studio change:

1. Import a project JSON from the Media Bin and confirm the redirect/prompt.
2. Export and re-import a bundle that contains a `> 4 MiB` asset; confirm the warning and relink flow.
3. Load a custom duration such as 101 s and confirm the timeline shows `1m 41s`.
4. Export at the project canvas size with looped BGM and confirm audio is present and not hard-clipped.
5. Confirm WebCodecs fallback asks before rendering. Confirm cancel stops a running export, and that a short range WebM still contains video and audio.
6. Import a JSON bundle that omits track `solo` and uses `cssPresetDurationMs: 0` on an audio clip; confirm it loads.
7. Add an effect clip and confirm preview, PNG, GIF, and WebM share the same compositor output, including 1080×1920 and 1080×1080 canvases with slam titles, fire-sweep anchors, HUD safe margins, and a 3D emblem.
8. Create, collapse, reorder, and delete a Media Bin group; confirm assets return to Ungrouped.
9. Check phone, tablet, and desktop layouts, including 44 px transport targets on small screens.
10. Confirm light and dark themes keep the 60-30-10 token roles.
