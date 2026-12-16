/**
 * Generates crisp, cel-shaded transparent SVG character sprites for the built-in
 * Anime Scene Reference Workflow so Track 2 composites cleanly over backgrounds
 * with genuine alpha transparency and expression variations.
 */

export type CharacterExpression = 'talk' | 'smile';

export function buildAnimeHeroineSvg(expression: CharacterExpression): string {
  const mouthMarkup =
    expression === 'talk'
      ? `<path d="M 232 232 Q 250 250 268 232 Q 250 225 232 232 Z" fill="#C84B61" stroke="#2D1E2F" stroke-width="3" />
         <path d="M 240 237 Q 250 244 260 237" fill="#F69CA8" />`
      : `<path d="M 234 233 Q 250 245 266 233" fill="none" stroke="#2D1E2F" stroke-width="3.2" stroke-linecap="round" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 680" width="500" height="680">
  <defs>
    <linearGradient id="hairGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2B3452" />
      <stop offset="60%" stop-color="#1A2138" />
      <stop offset="100%" stop-color="#111626" />
    </linearGradient>
    <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFE6D8" />
      <stop offset="100%" stop-color="#F7CBB8" />
    </linearGradient>
    <linearGradient id="blazerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2A364F" />
      <stop offset="100%" stop-color="#1B2335" />
    </linearGradient>
    <linearGradient id="ribbonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF6B35" />
      <stop offset="100%" stop-color="#D94518" />
    </linearGradient>
    <filter id="celShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#101828" flood-opacity="0.35" />
    </filter>
  </defs>

  <g filter="url(#celShadow)">
    <!-- Back Hair -->
    <path d="M 140 165 Q 115 280 128 420 Q 155 440 180 410 L 320 410 Q 345 440 372 420 Q 385 280 360 165 Q 320 75 250 75 Q 180 75 140 165 Z" fill="url(#hairGrad)" stroke="#101524" stroke-width="3.5" />

    <!-- Blazer / Uniform Shoulders -->
    <path d="M 118 675 L 138 410 Q 155 365 205 352 L 295 352 Q 345 365 362 410 L 382 675 Z" fill="url(#blazerGrad)" stroke="#101524" stroke-width="4" />

    <!-- White Collar & Shirt -->
    <path d="M 205 352 L 250 455 L 295 352 Z" fill="#F8F9FC" stroke="#101524" stroke-width="3" />
    <path d="M 192 355 L 228 422 L 250 385 L 272 422 L 308 355" fill="#FFFFFF" stroke="#101524" stroke-width="3" stroke-linejoin="round" />

    <!-- Signal Orange School Ribbon -->
    <path d="M 235 390 L 204 374 L 208 408 Z" fill="url(#ribbonGrad)" stroke="#101524" stroke-width="2.5" />
    <path d="M 265 390 L 296 374 L 292 408 Z" fill="url(#ribbonGrad)" stroke="#101524" stroke-width="2.5" />
    <path d="M 244 395 L 232 454 L 246 446 Z" fill="url(#ribbonGrad)" stroke="#101524" stroke-width="2.5" />
    <path d="M 256 395 L 268 454 L 254 446 Z" fill="url(#ribbonGrad)" stroke="#101524" stroke-width="2.5" />
    <circle cx="250" cy="390" r="9" fill="#FF7E4F" stroke="#101524" stroke-width="2.5" />

    <!-- Neck & Shadow -->
    <rect x="228" y="275" width="44" height="82" rx="14" fill="url(#skinGrad)" stroke="#2D1E2F" stroke-width="3" />
    <path d="M 229 292 Q 250 315 271 292 L 271 278 L 229 278 Z" fill="#EBB49F" />

    <!-- Ears -->
    <ellipse cx="163" cy="202" rx="11" ry="18" fill="url(#skinGrad)" stroke="#2D1E2F" stroke-width="3" />
    <ellipse cx="337" cy="202" rx="11" ry="18" fill="url(#skinGrad)" stroke="#2D1E2F" stroke-width="3" />

    <!-- Face -->
    <path d="M 166 150 Q 165 240 202 272 Q 250 302 298 272 Q 335 240 334 150 Q 332 95 250 95 Q 168 95 166 150 Z" fill="url(#skinGrad)" stroke="#2D1E2F" stroke-width="3.5" />

    <!-- Sunset Cheek Blush -->
    <ellipse cx="198" cy="218" rx="16" ry="7" fill="#FF8C82" opacity="0.45" />
    <ellipse cx="302" cy="218" rx="16" ry="7" fill="#FF8C82" opacity="0.45" />

    <!-- Anime Eyes (Left & Right) -->
    <g>
      <!-- Left Eye -->
      <path d="M 188 184 Q 208 172 226 184" fill="none" stroke="#181D31" stroke-width="5.5" stroke-linecap="round" />
      <ellipse cx="208" cy="196" rx="16" ry="19" fill="#FFFFFF" stroke="#181D31" stroke-width="2.5" />
      <ellipse cx="209" cy="197" rx="11" ry="15" fill="#2A62B8" />
      <ellipse cx="209" cy="201" rx="8" ry="10" fill="#17386E" />
      <circle cx="209" cy="197" r="4.5" fill="#0F172A" />
      <circle cx="203" cy="189" r="4.2" fill="#FFFFFF" />
      <circle cx="215" cy="204" r="2.2" fill="#FFFFFF" opacity="0.9" />

      <!-- Right Eye -->
      <path d="M 274 184 Q 292 172 312 184" fill="none" stroke="#181D31" stroke-width="5.5" stroke-linecap="round" />
      <ellipse cx="292" cy="196" rx="16" ry="19" fill="#FFFFFF" stroke="#181D31" stroke-width="2.5" />
      <ellipse cx="291" cy="197" rx="11" ry="15" fill="#2A62B8" />
      <ellipse cx="291" cy="201" rx="8" ry="10" fill="#17386E" />
      <circle cx="291" cy="197" r="4.5" fill="#0F172A" />
      <circle cx="285" cy="189" r="4.2" fill="#FFFFFF" />
      <circle cx="297" cy="204" r="2.2" fill="#FFFFFF" opacity="0.9" />
    </g>

    <!-- Eyebrows -->
    <path d="M 188 164 Q 208 156 226 163" fill="none" stroke="#1A2138" stroke-width="3" stroke-linecap="round" />
    <path d="M 274 163 Q 292 156 312 164" fill="none" stroke="#1A2138" stroke-width="3" stroke-linecap="round" />

    <!-- Nose -->
    <path d="M 248 208 L 245 217 L 251 218" fill="none" stroke="#C98D7B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />

    <!-- Mouth -->
    ${mouthMarkup}

    <!-- Front Bangs & Side Framing Strands -->
    <path d="M 150 165 Q 152 70 250 68 Q 348 70 350 165 Q 340 120 315 112 Q 320 158 302 182 Q 294 140 278 118 Q 272 165 256 184 Q 246 142 238 116 Q 222 162 204 182 Q 192 142 186 112 Q 162 126 150 165 Z" fill="url(#hairGrad)" stroke="#101524" stroke-width="3.5" stroke-linejoin="round" />

    <!-- Side Locks -->
    <path d="M 150 155 Q 134 245 154 335 Q 172 300 172 230 Z" fill="url(#hairGrad)" stroke="#101524" stroke-width="3" />
    <path d="M 350 155 Q 366 245 346 335 Q 328 300 328 230 Z" fill="url(#hairGrad)" stroke="#101524" stroke-width="3" />

    <!-- Anime Hair Highlight Band -->
    <path d="M 185 114 Q 250 100 315 114" fill="none" stroke="#5A72A8" stroke-width="5" stroke-linecap="round" opacity="0.65" />

    <!-- Hairpin Accent (DORFic Signal Orange) -->
    <rect x="294" y="132" width="28" height="7" rx="3.5" transform="rotate(-14 294 132)" fill="#FF6B35" stroke="#101524" stroke-width="2" />
  </g>
</svg>`;
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
