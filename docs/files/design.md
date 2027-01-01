# CelFrame Studio — Design Guidelines

**Document Version:** 1.2.0  
**Status:** Active  
**Author:** [FeithNoir](https://github.com/FeithNoir)

CelFrame Studio is an Operate surface: a working animation desk. The interface should disappear into the task. Brand lives in precise tokens, hairline borders, and tabular timecode, not in decoration.

## 1. Visual Identity

The product uses a DORFic “animation desk” language:

- Crisp `1px` borders
- Tabular monospaced timecodes (`font-variant-numeric: tabular-nums`)
- Warm paper light theme and charcoal nocturne dark theme
- Signal accent reserved for playhead, selection, and primary actions

Display type is Plus Jakarta Sans. Body type is DM Sans. Measurement and timecode use JetBrains Mono.

## 2. 60-30-10 Color System

| Proportion | Role | Light Mode (Daylight DORFic) | Dark Mode (Studio Nocturne) |
| :--- | :--- | :--- | :--- |
| **60% Dominant** | Canvas, timeline wells, workspace background | Warm Alabaster `#F4F3EF` | Deep Charcoal Slate `#141619` |
| **30% Secondary** | Inspector, toolbars, media bin, drawers | Frosted Stone `#E6E4DD` | Elevated Graphite `#1E2126` |
| **10% Accent** | Playhead, keyframes, primary CTAs, framing handles | Signal Orange `#FF5A1F` / Cobalt `#0066FF` | Luminous Amber `#FF6B35` / Electric Cyan `#38BDF8` |

Tokens live as CSS custom properties on `:root` and `.dark`. Components read the tokens; they do not hard-code theme palettes except for clip-kind stripes and the stage selection outline.

Semantic states:

- Accent primary: current playhead, selected clip, missing-asset warning, export CTA
- Accent secondary: snap, guides, keyframe pins, informational notices
- Muted text: metadata, inactive tabs, helper copy
- Hairline borders: structure; strong borders: interactive edges and selected clips

## 3. Layout Policy

**Zero-margin layout.** Spacing comes from flex/grid `gap` and internal `padding`. The global reset sets `margin: 0`. Do not reintroduce margin for layout.

The shell is locked to `100dvh` with `overflow: clip` and does not scroll the page. Panels scroll internally. Focusing an inspector field must not shift the top bar off-screen.

### Breakpoints

| Range | Composition |
| :--- | :--- |
| **Base `< 768px`** | Stacked workspace, bottom tab bar for Stage / Timeline / Assets / Inspector, transport targets at least 44 px |
| **Tablet `>= 768px`** | Media bin + split stage/timeline, slide-over inspector |
| **Desktop `>= 1024px`** | Full workstation: bin, stage/timeline, inspector |
| **Wide `>= 1440px`** | Same workstation with more timeline room and two-line clip labels |

The top bar keeps one wordmark, section actions, and a single primary **Export Video** button. On small screens the wordmark and export action remain reachable; secondary nav may collapse.

## 4. Workstation Regions

1. **Top bar** — identity, Stage / Subtitles / Project JSON / MCP Server, export.
2. **Media & Font Bin** — import, search, filters, insert, delete, missing-asset relink, collapsible groups, and Add Effect.
3. **Stage viewport** — scaled composition, selection, drag, safe guides, transport, and effect canvases drawn by `renderEffect()`. Below the `lg` breakpoint the transport stacks so Play and Loop stay fully visible.
4. **Timeline** — tracks, virtualized clips, snap, zoom, Fit Sequence, truthful duration. Effect clips use an amber stripe and an `FX ·` label.
5. **Inspector** — composition settings or clip transform, audio loop/fades, framing presets, nameplates, keyframes, subtitle/HTML editors, and per-effect parameters including seed, in-point, transparency, source PNG, HUD safe margins, floor perspective, fire-sweep text position, and ornament banner labels.
6. **Modals** — export, batch subtitles, project JSON/ZIP, MCP inspector.

Empty states teach the next action. Error and status banners always include a dismiss control.

## 5. Timeline Legibility

- Sequence duration that is not a preset displays as a custom option, for example `Length: 1m 41s (Custom)`.
- Clip labels may wrap to two lines on the taller track row.
- Full clip titles are available through native `title` tooltips.
- **Fit Sequence** zooms the timeline so the whole composition fits the current viewport.
- Missing media is badged on both the bin row and the clip.

## 6. Stage and Framing

Character sprites keep proportional contain fitting by default. Framing presets write an explicit transform:

- Full Body (Centered)
- Half Body — Anchored Bottom Left / Center / Right
- Bust / Close-Up — Anchored Bottom

Optional lower-third nameplates sit opposite the subtitle zone. Subtitles remain in the lower center band; nameplates occupy the left or right lower third.

## 7. Motion and Feedback

Motion communicates state: play/pause, modal open, progress, selection. UI transitions stay short. CSS animation presets on the stage are deterministic mirrors of the export compositor, not decorative page motion.

Honor `prefers-reduced-motion`. Focus rings, selection color, caret, and scrollbars use the token palette.

## 8. Copy and Controls

Controls name the action: Import, Relink File..., Fit Sequence, Download Again, Open in Project Loader.

Errors name the problem and the recovery. A project file dropped on the Media Bin must say that it belongs in Project JSON, not only that the signature is unknown.

Export resolution labels distinguish **Draft 720p** from the project’s full canvas size.

Export progress uses `role="status"` and `aria-live="polite"`, with `data-export-status` and `data-export-percent` for the current phase. The status text names submitted frames and encoded frames, and a running export exposes **Cancel Export**.

## 9. Accessibility Floor

- Keyboard: Space play/pause, arrows step frames, Ctrl/Cmd+Z undo/redo
- Visible focus
- Labels on icon-only buttons
- 44 px minimum hit targets on the mobile transport, tab bar, and inspector boolean rows
- Contrast: body text at least 4.5:1 against its surface

## 10. What Not to Do

- Do not use margin for layout spacing
- Do not hide missing assets or silent audio loss
- Do not default export to 720p when the project canvas is larger without labeling it as a draft
- Do not truncate the only readable copy of a clip title without a tooltip
- Do not introduce a second visual language for modals or mobile drawers
