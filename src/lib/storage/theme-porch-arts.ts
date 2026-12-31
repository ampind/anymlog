/**
 * Built-in pure-SVG porch entrance artworks (zero JS, pure CSS @keyframes, Safari/Chrome consistent).
 * Also bundled as `porch-art.svg` when exporting built-in themes as standard Theme Pack v2 .zip files.
 */

export const MONO_NOIR_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none" class="w-full h-full">
  <style>
    .mn-mark { opacity: 0; animation: mnFade 600ms cubic-bezier(0.16, 1, 0.3, 1) 120ms forwards; }
    .mn-rule { stroke-dasharray: 1440; stroke-dashoffset: 1440; animation: mnDraw 900ms cubic-bezier(0.16, 1, 0.3, 1) 80ms forwards; }
    @keyframes mnFade { to { opacity: 1; } }
    @keyframes mnDraw { to { stroke-dashoffset: 0; } }
    @media (prefers-reduced-motion: reduce) {
      .mn-mark { opacity: 1; animation: none; }
      .mn-rule { stroke-dashoffset: 0; animation: none; }
    }
  </style>
  <g class="mn-mark" stroke="#C8C8C8" stroke-width="1">
    <path d="M32 48 V32 H48"/>
    <path d="M1392 32 H1408 V48"/>
    <path d="M32 852 V868 H48"/>
    <path d="M1392 868 H1408 V852"/>
  </g>
  <line class="mn-rule" x1="32" y1="216" x2="1408" y2="216" stroke="#EAEAEA" stroke-width="1"/>
  <text class="mn-mark" x="32" y="236" fill="#8C8C8C" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2">01 / ARCHIVE</text>
  <text class="mn-mark" x="1408" y="236" text-anchor="end" fill="#8C8C8C" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2">MONOGRAPH</text>
</svg>`;

export const COBALT_TECH_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 420" fill="none" class="w-full h-full">
  <style>
    .ct-arc { stroke-dasharray: 900; stroke-dashoffset: 900; animation: ctDraw 1100ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
    .ct-arc-2 { animation-delay: 140ms; }
    .ct-arc-3 { animation-delay: 260ms; }
    .ct-node { opacity: 0; animation: ctFade 500ms ease-out 520ms forwards; }
    @keyframes ctDraw { to { stroke-dashoffset: 0; } }
    @keyframes ctFade { to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      .ct-arc { stroke-dashoffset: 0; animation: none; }
      .ct-node { opacity: 1; animation: none; }
    }
  </style>
  <circle class="ct-arc" cx="480" cy="0" r="340" stroke="#2563EB" stroke-opacity="0.18" stroke-width="1"/>
  <circle class="ct-arc ct-arc-2" cx="480" cy="0" r="248" stroke="#2563EB" stroke-opacity="0.14" stroke-width="1" stroke-dasharray="4 6"/>
  <circle class="ct-arc ct-arc-3" cx="480" cy="0" r="160" stroke="#1B4B8A" stroke-opacity="0.22" stroke-width="1"/>
  <line class="ct-arc ct-arc-2" x1="480" y1="0" x2="110" y2="120" stroke="#2563EB" stroke-opacity="0.15" stroke-width="1"/>
  <line class="ct-arc ct-arc-3" x1="480" y1="0" x2="260" y2="330" stroke="#2563EB" stroke-opacity="0.12" stroke-width="1"/>
  <g class="ct-node">
    <circle cx="322" cy="148" r="3.5" fill="#F7FAFD" stroke="#2563EB" stroke-opacity="0.55" stroke-width="1.2"/>
    <path d="M314 148 H330 M322 140 V156" stroke="#2563EB" stroke-opacity="0.35" stroke-width="0.8"/>
  </g>
</svg>`;

export const VELVET_DUSK_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 400" fill="none" class="w-full h-full">
  <style>
    .vd-arc { stroke-dasharray: 820; stroke-dashoffset: 820; animation: vdDraw 1400ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }
    .vd-arc-2 { animation-delay: 180ms; }
    .vd-moon { opacity: 0; transform-origin: 356px 118px; animation: vdMoon 900ms ease-out 360ms forwards; }
    .vd-star { opacity: 0; animation: vdStar 700ms ease-out 650ms forwards; }
    @keyframes vdDraw { to { stroke-dashoffset: 0; } }
    @keyframes vdMoon { from { opacity: 0; transform: scale(0.92); } to { opacity: 0.72; transform: scale(1); } }
    @keyframes vdStar { to { opacity: 0.65; } }
    @media (prefers-reduced-motion: reduce) {
      .vd-arc { stroke-dashoffset: 0; animation: none; }
      .vd-moon { opacity: 0.72; animation: none; }
      .vd-star { opacity: 0.65; animation: none; }
    }
  </style>
  <circle class="vd-arc" cx="460" cy="0" r="320" stroke="#C4B5FD" stroke-opacity="0.18" stroke-width="1"/>
  <circle class="vd-arc vd-arc-2" cx="460" cy="0" r="245" stroke="#E6E1F7" stroke-opacity="0.12" stroke-width="1" stroke-dasharray="3 7"/>
  <path class="vd-moon" d="M362 96 A24 24 0 1 0 384 132 A19 19 0 1 1 362 96 Z" fill="#E6E1F7" fill-opacity="0.38" stroke="#C4B5FD" stroke-opacity="0.45" stroke-width="0.9"/>
  <g class="vd-star" fill="#E6E1F7">
    <path d="M294 166 L296 172 L302 174 L296 176 L294 182 L292 176 L286 174 L292 172 Z" fill-opacity="0.55"/>
    <path d="M398 188 L399.5 192 L403.5 193.5 L399.5 195 L398 199 L396.5 195 L392.5 193.5 L396.5 192 Z" fill-opacity="0.45"/>
    <circle cx="336" cy="226" r="1.6" fill="#C4B5FD" fill-opacity="0.5"/>
  </g>
</svg>`;

export const BLUSH_CAMELLIA_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 380" fill="none" class="w-full h-full">
  <style>
    .bc-stem { stroke-dasharray: 420; stroke-dashoffset: 420; animation: bcDraw 1200ms cubic-bezier(0.22, 1, 0.36, 1) forwards; }
    .bc-petal { opacity: 0; transform-origin: 256px 146px; animation: bcBloom 850ms cubic-bezier(0.22, 1, 0.36, 1) 480ms forwards; }
    .bc-leaf { opacity: 0; animation: bcLeaf 700ms ease-out 320ms forwards; }
    @keyframes bcDraw { to { stroke-dashoffset: 0; } }
    @keyframes bcBloom { from { opacity: 0; transform: scale(0.86); } to { opacity: 1; transform: scale(1); } }
    @keyframes bcLeaf { to { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) {
      .bc-stem { stroke-dashoffset: 0; animation: none; }
      .bc-petal, .bc-leaf { opacity: 1; animation: none; }
    }
  </style>
  <path class="bc-stem" d="M440 16 C382 42 326 84 268 136" stroke="#8C3F50" stroke-opacity="0.38" stroke-width="1.4" stroke-linecap="round"/>
  <path class="bc-stem" d="M356 64 C324 58 292 64 266 78" stroke="#8C3F50" stroke-opacity="0.28" stroke-width="1.1" stroke-linecap="round"/>
  <path class="bc-stem" d="M312 100 C320 132 318 164 304 192" stroke="#8C3F50" stroke-opacity="0.26" stroke-width="1.1" stroke-linecap="round"/>
  <g class="bc-leaf" stroke="#8C3F50" stroke-opacity="0.34" stroke-width="1">
    <path d="M266 78 C246 72 232 82 224 94 C242 98 258 92 266 78 Z" fill="#F5E6E9" fill-opacity="0.5"/>
    <path d="M304 192 C292 206 296 222 308 232 C318 218 316 202 304 192 Z" fill="#F5E6E9" fill-opacity="0.45"/>
  </g>
  <g class="bc-petal">
    <path d="M264 136 C244 108 206 112 204 136 C202 156 232 166 264 146 Z" fill="#D4788B" fill-opacity="0.26" stroke="#8C3F50" stroke-opacity="0.32" stroke-width="0.9"/>
    <path d="M264 144 C252 174 282 192 300 176 C314 162 294 142 264 144 Z" fill="#D4788B" fill-opacity="0.22" stroke="#8C3F50" stroke-opacity="0.28" stroke-width="0.9"/>
    <circle cx="264" cy="142" r="3" fill="#8C3F50" fill-opacity="0.42"/>
  </g>
</svg>`;
