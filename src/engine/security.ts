import DOMPurify from 'dompurify';
import type {AssetKind} from '../types/studio';

export interface ValidatedMediaFile {
  ok: true;
  kind: AssetKind;
  mimeType: string;
  extension: string;
}

export interface RejectedMediaFile {
  ok: false;
  reason: string;
}

export type MediaValidationResult = ValidatedMediaFile | RejectedMediaFile;

const MAX_FILE_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB safety cap in browser mode
const MAX_TEXT_ASSET_BYTES = 5 * 1024 * 1024; // 5 MB cap for SVG/SRT/VTT

function startsWithBytes(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Validates uploaded media files by inspecting magic bytes (file signatures)
 * rather than trusting filenames or browser-reported MIME types alone.
 */
export async function validateMediaMagicBytes(file: File): Promise<MediaValidationResult> {
  if (file.size === 0) {
    return {ok: false, reason: 'File is empty.'};
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {ok: false, reason: 'File exceeds the 250 MB workspace limit.'};
  }

  const headerSlice = await file.slice(0, 64).arrayBuffer();
  const bytes = new Uint8Array(headerSlice);
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return {ok: true, kind: 'image', mimeType: 'image/png', extension: 'png'};
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return {ok: true, kind: 'image', mimeType: 'image/jpeg', extension: 'jpg'};
  }

  // GIF: GIF87a or GIF89a
  if (asciiAt(bytes, 0, 'GIF87a') || asciiAt(bytes, 0, 'GIF89a')) {
    return {ok: true, kind: 'gif', mimeType: 'image/gif', extension: 'gif'};
  }

  // RIFF container: WEBP or WAV
  if (asciiAt(bytes, 0, 'RIFF')) {
    if (asciiAt(bytes, 8, 'WEBP')) {
      return {ok: true, kind: 'image', mimeType: 'image/webp', extension: 'webp'};
    }
    if (asciiAt(bytes, 8, 'WAVE')) {
      return {ok: true, kind: 'audio', mimeType: 'audio/wav', extension: 'wav'};
    }
  }

  // WebM / Matroska: 1A 45 DF A3
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return {ok: true, kind: 'video', mimeType: 'video/webm', extension: 'webm'};
  }

  // ISO BMFF (MP4, MOV, AVIF): 'ftyp' at offset 4
  if (asciiAt(bytes, 4, 'ftyp')) {
    if (asciiAt(bytes, 8, 'avif') || asciiAt(bytes, 8, 'avis')) {
      return {ok: true, kind: 'image', mimeType: 'image/avif', extension: 'avif'};
    }
    if (asciiAt(bytes, 8, 'qt  ')) {
      return {ok: true, kind: 'video', mimeType: 'video/quicktime', extension: 'mov'};
    }
    return {ok: true, kind: 'video', mimeType: 'video/mp4', extension: 'mp4'};
  }

  // OGG: OggS
  if (asciiAt(bytes, 0, 'OggS')) {
    return {ok: true, kind: 'audio', mimeType: 'audio/ogg', extension: 'ogg'};
  }

  // FLAC: fLaC
  if (asciiAt(bytes, 0, 'fLaC')) {
    return {ok: true, kind: 'audio', mimeType: 'audio/flac', extension: 'flac'};
  }

  // MP3: ID3 or MPEG sync frame (FF FB / FF F3 / FF F2)
  if (
    asciiAt(bytes, 0, 'ID3') ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return {ok: true, kind: 'audio', mimeType: 'audio/mpeg', extension: 'mp3'};
  }

  // Fonts: WOFF2 ('wOF2'), WOFF ('wOFF'), OTF ('OTTO'), TTF (00 01 00 00)
  if (asciiAt(bytes, 0, 'wOF2')) {
    return {ok: true, kind: 'font', mimeType: 'font/woff2', extension: 'woff2'};
  }
  if (asciiAt(bytes, 0, 'wOFF')) {
    return {ok: true, kind: 'font', mimeType: 'font/woff', extension: 'woff'};
  }
  if (asciiAt(bytes, 0, 'OTTO')) {
    return {ok: true, kind: 'font', mimeType: 'font/otf', extension: 'otf'};
  }
  if (startsWithBytes(bytes, [0x00, 0x01, 0x00, 0x00])) {
    return {ok: true, kind: 'font', mimeType: 'font/ttf', extension: 'ttf'};
  }

  // SVG (text XML check with size cap)
  if (ext === 'svg' || file.type === 'image/svg+xml') {
    if (file.size > MAX_TEXT_ASSET_BYTES) {
      return {ok: false, reason: 'SVG file exceeds the 5 MB limit.'};
    }
    const textPreview = await file.slice(0, 1024).text();
    if (/<svg[\s>]/i.test(textPreview)) {
      return {ok: true, kind: 'svg', mimeType: 'image/svg+xml', extension: 'svg'};
    }
    return {ok: false, reason: 'File does not contain a valid <svg> root element.'};
  }

  return {
    ok: false,
    reason: `Unsupported or unrecognized file signature for "${file.name}".`,
  };
}

const ALLOWED_HTML_TAGS = [
  'div',
  'span',
  'p',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'br',
  'ruby',
  'rt',
  'rp',
  'mark',
  'small',
];

const ALLOWED_HTML_ATTR = ['style', 'class', 'dir', 'lang'];

/**
 * Strips any <script>, <iframe>, event handlers, or unsafe CSS url(...) calls
 * from user-authored HTML/CSS typography overlays before stage mounting.
 */
export function sanitizeHtmlOverlay(rawHtml: string): string {
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: ALLOWED_HTML_TAGS,
    ALLOWED_ATTR: ALLOWED_HTML_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'style'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover'],
  });
  // Neutralize any external CSS url(...) inside inline style attributes
  return clean.replace(/url\s*\([^)]*\)/gi, 'none');
}

/**
 * Sanitizes imported SVG markup to prevent embedded scripts or foreignObject XSS.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const clean = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: {svg: true, svgFilters: true},
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'foreignObject'],
    FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onbegin', 'onend'],
  });
  return clean.replace(/url\s*\(\s*['"]?\s*(?:https?:|javascript:|data:text)/gi, 'none(');
}
