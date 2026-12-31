/**
 * Built-in porch entrance artwork for `mono-noir` (素墨灰韵 · 极简水墨修竹 × 瑞士建筑标尺).
 * Pure SVG + CSS @keyframes, zero JS, zero CSS blur(), Safari/Chrome 100% identical.
 * Strict monochrome palette: #FFFFFF / #141414 / #595959 / #8C8C8C / #D4D4D4.
 */

export const MONO_NOIR_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 490" fill="none" class="w-full h-full overflow-visible">
  <defs>
    <!-- Strict monochrome sumi-ink & Swiss architectural grayscale gradients -->
    <linearGradient id="mn-ink-hero" x1="560" y1="54" x2="196" y2="232" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#141414" stop-opacity="0.94"/>
      <stop offset="55%" stop-color="#141414" stop-opacity="0.84"/>
      <stop offset="100%" stop-color="#595959" stop-opacity="0.76"/>
    </linearGradient>
    <linearGradient id="mn-ink-mid" x1="562" y1="168" x2="352" y2="392" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#595959" stop-opacity="0.78"/>
      <stop offset="65%" stop-color="#595959" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="#8C8C8C" stop-opacity="0.52"/>
    </linearGradient>
    <linearGradient id="mn-ink-far" x1="560" y1="112" x2="238" y2="38" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8C8C8C" stop-opacity="0.46"/>
      <stop offset="68%" stop-color="#8C8C8C" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#D4D4D4" stop-opacity="0.28"/>
    </linearGradient>
    <linearGradient id="mn-leaf-ink-dark" x1="0" y1="0" x2="54" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#141414" stop-opacity="0.92"/>
      <stop offset="68%" stop-color="#141414" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="#595959" stop-opacity="0.68"/>
    </linearGradient>
    <linearGradient id="mn-leaf-ink-charcoal" x1="0" y1="0" x2="44" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#595959" stop-opacity="0.82"/>
      <stop offset="72%" stop-color="#595959" stop-opacity="0.68"/>
      <stop offset="100%" stop-color="#8C8C8C" stop-opacity="0.52"/>
    </linearGradient>
    <linearGradient id="mn-leaf-ink-mist" x1="0" y1="0" x2="42" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8C8C8C" stop-opacity="0.42"/>
      <stop offset="75%" stop-color="#8C8C8C" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#D4D4D4" stop-opacity="0.18"/>
    </linearGradient>

    <!-- Reusable razor-clean geometric sumi-e bamboo leaf organs (origin 0,0 at petiole base) -->
    <!-- 1. Primary sharp bamboo blade (54px) -->
    <g id="mn-def-leaf-lg">
      <path d="M 0 0 L 4.2 0" stroke="#141414" stroke-opacity="0.82" stroke-width="0.9" stroke-linecap="round"/>
      <path d="M 3.8 0 C 11.5 -4.4, 25.5 -4.8, 40.5 -1.8 C 46.2 -0.6, 50.8 0.3, 55.4 1.2 C 49.6 1.9, 43.8 2.9, 36.8 3.6 C 22.8 5.1, 10.6 3.5, 3.8 0 Z" fill="url(#mn-leaf-ink-dark)"/>
      <path d="M 5.2 0.1 Q 27.5 -0.4, 48.2 0.9" stroke="#FFFFFF" stroke-opacity="0.34" stroke-width="0.52" stroke-linecap="round"/>
    </g>

    <!-- 2. Medium charcoal companion blade (43px) -->
    <g id="mn-def-leaf-md">
      <path d="M 0 0 L 3.4 0" stroke="#595959" stroke-opacity="0.76" stroke-width="0.8" stroke-linecap="round"/>
      <path d="M 3.1 0 C 9.4 -3.5, 20.6 -3.8, 32.4 -1.4 C 37.2 -0.4, 40.8 0.3, 44.2 0.9 C 39.4 1.6, 34.4 2.4, 28.8 2.9 C 18.2 3.9, 8.6 2.7, 3.1 0 Z" fill="url(#mn-leaf-ink-charcoal)"/>
      <path d="M 4.4 0.1 Q 22 -0.3, 38.4 0.7" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="0.45" stroke-linecap="round"/>
    </g>

    <!-- 3. Slender young tip blade (34px) -->
    <g id="mn-def-leaf-slender">
      <path d="M 0 0 C 7.2 -2.4, 16.8 -2.6, 27.4 -0.7 L 34.8 0.8 C 26.2 1.8, 15.6 2.3, 6.2 1.2 Z" fill="url(#mn-leaf-ink-dark)"/>
    </g>

    <!-- 4. Distant mist shadow blade (41px, background depth layer) -->
    <g id="mn-def-leaf-mist">
      <path d="M 0 0 C 8.8 -3.3, 19.8 -3.6, 31.8 -1.2 L 41.6 0.8 C 32.4 2.2, 18.4 3.4, 5.4 1.4 Z" fill="url(#mn-leaf-ink-mist)"/>
    </g>

    <!-- 5. Swiss precision crosshair reticle -->
    <g id="mn-def-reticle">
      <line x1="-6" y1="0" x2="6" y2="0" stroke="#8C8C8C" stroke-width="0.75"/>
      <line x1="0" y1="-6" x2="0" y2="6" stroke="#8C8C8C" stroke-width="0.75"/>
      <circle cx="0" cy="0" r="3" stroke="#D4D4D4" stroke-width="0.75"/>
      <circle cx="0" cy="0" r="0.9" fill="#595959"/>
    </g>

    <!-- Segmented culm draw masks (simulating internode-by-internode calligraphic bamboo strokes) -->
    <mask id="mn-mask-culm-far" maskUnits="userSpaceOnUse">
      <path class="mn-mask-draw mn-d-far-1" pathLength="1" d="M 566 116 Q 510 96, 456 80" stroke="white" stroke-width="10" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-far-2" pathLength="1" d="M 454 79 Q 396 63, 340 52" stroke="white" stroke-width="9" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-far-3" pathLength="1" d="M 338 51 Q 288 43, 240 38" stroke="white" stroke-width="7" stroke-linecap="round"/>
    </mask>

    <mask id="mn-mask-culm-mid" maskUnits="userSpaceOnUse">
      <path class="mn-mask-draw mn-d-mid-1" pathLength="1" d="M 566 172 Q 532 206, 498 240" stroke="white" stroke-width="11" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-mid-2" pathLength="1" d="M 496 242 Q 464 276, 434 310" stroke="white" stroke-width="9.5" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-mid-3" pathLength="1" d="M 432 312 Q 406 344, 382 376" stroke="white" stroke-width="8" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-mid-4" pathLength="1" d="M 380 378 Q 366 398, 352 416" stroke="white" stroke-width="6.5" stroke-linecap="round"/>
    </mask>

    <mask id="mn-mask-culm-hero" maskUnits="userSpaceOnUse">
      <path class="mn-mask-draw mn-d-hero-1" pathLength="1" d="M 568 54 Q 532 67, 496 82" stroke="white" stroke-width="14" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-hero-2" pathLength="1" d="M 494 83 Q 459 98, 424 115" stroke="white" stroke-width="12.5" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-hero-3" pathLength="1" d="M 422 116 Q 386 134, 352 152" stroke="white" stroke-width="11" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-hero-4" pathLength="1" d="M 350 153 Q 314 172, 280 191" stroke="white" stroke-width="9.5" stroke-linecap="round"/>
      <path class="mn-mask-draw mn-d-hero-5" pathLength="1" d="M 278 192 Q 240 213, 202 234" stroke="white" stroke-width="8" stroke-linecap="round"/>
    </mask>
  </defs>

  <style>
    /* Stage 1: Architectural datum axes, vernier ruler & crosshairs (40ms - 920ms) */
    .mn-axis-line {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: mnLineDraw 820ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .mn-axis-h { animation-delay: 50ms; }
    .mn-axis-v { animation-delay: 130ms; }
    .mn-axis-sub { animation-delay: 240ms; animation-duration: 920ms; }
    .mn-arc-guide {
      opacity: 0;
      animation: mnFadeTo 880ms cubic-bezier(0.16, 1, 0.3, 1) 260ms forwards;
    }
    .mn-tick-group {
      opacity: 0;
      animation: mnFadeTo 560ms ease-out 220ms forwards;
    }
    .mn-reticle-pop {
      opacity: 0;
      transform-origin: 0 0;
      animation: mnReticleIn 520ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .mn-ret-1 { animation-delay: 120ms; }
    .mn-ret-2 { animation-delay: 320ms; }
    .mn-ret-3 { animation-delay: 440ms; }
    .mn-ret-4 { animation-delay: 560ms; }

    /* Stage 2: Bamboo culm internode segmented growth with nodal pauses (300ms - 2360ms) */
    .mn-mask-draw {
      opacity: 0;
      stroke-dasharray: 1.12 3;
      stroke-dashoffset: 1.12;
      animation: mnMaskStroke 340ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .mn-d-far-1 { animation-delay: 300ms; animation-duration: 360ms; }
    .mn-d-far-2 { animation-delay: 720ms; animation-duration: 360ms; }
    .mn-d-far-3 { animation-delay: 1140ms; animation-duration: 380ms; }

    .mn-d-hero-1 { animation-delay: 380ms; animation-duration: 330ms; }
    .mn-d-hero-2 { animation-delay: 780ms; animation-duration: 330ms; }
    .mn-d-hero-3 { animation-delay: 1180ms; animation-duration: 340ms; }
    .mn-d-hero-4 { animation-delay: 1590ms; animation-duration: 340ms; }
    .mn-d-hero-5 { animation-delay: 1990ms; animation-duration: 360ms; }

    .mn-d-mid-1 { animation-delay: 540ms; animation-duration: 340ms; }
    .mn-d-mid-2 { animation-delay: 950ms; animation-duration: 340ms; }
    .mn-d-mid-3 { animation-delay: 1360ms; animation-duration: 350ms; }
    .mn-d-mid-4 { animation-delay: 1770ms; animation-duration: 350ms; }

    .mn-node-ring {
      opacity: 0;
      transform-origin: 0 0;
      animation: mnNodeStamp 320ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .mn-nr-1 { animation-delay: 690ms; }
    .mn-nr-2 { animation-delay: 1090ms; }
    .mn-nr-3 { animation-delay: 1500ms; }
    .mn-nr-4 { animation-delay: 1910ms; }
    .mn-nr-m1 { animation-delay: 860ms; }
    .mn-nr-m2 { animation-delay: 1270ms; }
    .mn-nr-m3 { animation-delay: 1680ms; }

    .mn-twig-draw {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: mnLineDraw 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .mn-tw-1 { animation-delay: 980ms; }
    .mn-tw-2 { animation-delay: 1380ms; }
    .mn-tw-3 { animation-delay: 1780ms; }
    .mn-tw-4 { animation-delay: 2120ms; }
    .mn-tw-m1 { animation-delay: 1180ms; }
    .mn-tw-m2 { animation-delay: 1620ms; }
    .mn-tw-f1 { animation-delay: 1020ms; }

    /* Stage 3: Two-layer sumi bamboo foliage unfolding (1220ms - 3180ms) */
    .mn-leaf-unfurl {
      opacity: 0;
      transform-origin: 0 0;
      animation: mnLeafOpen 820ms cubic-bezier(0.2, 0.95, 0.3, 1) forwards;
    }
    .mn-lf-f1 { animation-delay: 1180ms; }
    .mn-lf-f2 { animation-delay: 1310ms; }
    .mn-lf-f3 { animation-delay: 1460ms; }
    .mn-lf-1 { animation-delay: 1320ms; }
    .mn-lf-2 { animation-delay: 1420ms; }
    .mn-lf-3 { animation-delay: 1520ms; }
    .mn-lf-4 { animation-delay: 1680ms; }
    .mn-lf-5 { animation-delay: 1780ms; }
    .mn-lf-6 { animation-delay: 1880ms; }
    .mn-lf-7 { animation-delay: 2040ms; }
    .mn-lf-8 { animation-delay: 2140ms; }
    .mn-lf-9 { animation-delay: 2240ms; }
    .mn-lf-10 { animation-delay: 2360ms; }
    .mn-lf-11 { animation-delay: 2460ms; }
    .mn-lf-m1 { animation-delay: 1560ms; }
    .mn-lf-m2 { animation-delay: 1670ms; }
    .mn-lf-m3 { animation-delay: 1940ms; }
    .mn-lf-m4 { animation-delay: 2050ms; }
    .mn-lf-m5 { animation-delay: 2160ms; }

    /* Stage 4: Ultra-subtle ambient breeze on bamboo tips & distal blades (stationary Swiss grid) */
    .mn-breeze-canopy {
      transform-origin: 564px 64px;
      animation: mnCanopySway 14.4s ease-in-out 2600ms infinite;
    }
    .mn-breeze-tip-a {
      transform-origin: 0 0;
      animation: mnTipFlutterA 9.6s ease-in-out 2900ms infinite;
    }
    .mn-breeze-tip-b {
      transform-origin: 0 0;
      animation: mnTipFlutterB 11.4s ease-in-out 3200ms infinite;
    }

    @keyframes mnLineDraw {
      to { stroke-dashoffset: 0; }
    }
    @keyframes mnFadeTo {
      to { opacity: 1; }
    }
    @keyframes mnReticleIn {
      0% { opacity: 0; transform: scale(0.45); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes mnMaskStroke {
      0% { opacity: 0; stroke-dashoffset: 1.12; }
      4% { opacity: 1; stroke-dashoffset: 1.08; }
      100% { opacity: 1; stroke-dashoffset: 0; }
    }
    @keyframes mnNodeStamp {
      0% { opacity: 0; transform: scale(0.6); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes mnLeafOpen {
      0% { opacity: 0; transform: scale(0.08) rotate(-13deg); }
      74% { opacity: 0.96; transform: scale(1.03) rotate(1.4deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes mnCanopySway {
      0%, 100% { transform: rotate(0deg); }
      42% { transform: rotate(-0.62deg); }
      76% { transform: rotate(0.34deg); }
    }
    @keyframes mnTipFlutterA {
      0%, 100% { transform: rotate(0deg); }
      48% { transform: rotate(-1.45deg); }
      82% { transform: rotate(0.65deg); }
    }
    @keyframes mnTipFlutterB {
      0%, 100% { transform: rotate(0deg); }
      38% { transform: rotate(1.15deg); }
      74% { transform: rotate(-0.85deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .mn-axis-line, .mn-twig-draw {
        animation: none !important;
        stroke-dashoffset: 0 !important;
      }
      .mn-arc-guide, .mn-tick-group, .mn-reticle-pop, .mn-node-ring, .mn-leaf-unfurl {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .mn-mask-draw {
        animation: none !important;
        opacity: 1 !important;
        stroke-dasharray: none !important;
        stroke-dashoffset: 0 !important;
      }
      .mn-breeze-canopy, .mn-breeze-tip-a, .mn-breeze-tip-b {
        animation: none !important;
        transform: none !important;
      }
    }
  </style>

  <!-- ==================== LAYER 1: SWISS ARCHITECTURAL DATUM RULER & CROSSHAIRS (STATIONARY) ==================== -->
  <g aria-hidden="true">
    <!-- Primary 0.75px architectural datum hairlines -->
    <line class="mn-axis-line mn-axis-h" pathLength="1" x1="546" y1="28" x2="178" y2="28" stroke="#D4D4D4" stroke-width="0.75"/>
    <line class="mn-axis-line mn-axis-v" pathLength="1" x1="532" y1="12" x2="532" y2="404" stroke="#D4D4D4" stroke-width="0.75"/>
    <!-- Secondary datum guide & elevation diagonal -->
    <line class="mn-axis-line mn-axis-sub" pathLength="1" x1="532" y1="188" x2="368" y2="188" stroke="#D4D4D4" stroke-opacity="0.65" stroke-width="0.75"/>
    <line class="mn-axis-line mn-axis-sub" pathLength="1" x1="384" y1="20" x2="384" y2="112" stroke="#D4D4D4" stroke-opacity="0.6" stroke-width="0.75"/>

    <!-- Elevation quadrant compass arcs centered at datum origin (532, 28) -->
    <g class="mn-arc-guide">
      <path d="M 352 28 A 180 180 0 0 0 532 208" stroke="#D4D4D4" stroke-width="0.75" stroke-dasharray="2.5 5.5"/>
      <path d="M 436 28 A 96 96 0 0 0 532 124" stroke="#D4D4D4" stroke-opacity="0.75" stroke-width="0.75"/>
    </g>

    <!-- Horizontal top vernier ticks (every 24px from 532 leftward to 220) -->
    <g class="mn-tick-group">
      <path d="M 508 28 V 32.5 M 484 28 V 34.5 M 460 28 V 32.5 M 436 28 V 36 M 412 28 V 32.5 M 360 28 V 32.5 M 336 28 V 34.5 M 312 28 V 32.5 M 288 28 V 36 M 264 28 V 32.5 M 240 28 V 34.5 M 216 28 V 32.5" stroke="#D4D4D4" stroke-width="0.75"/>
      <path d="M 436 24 V 28 M 288 24 V 28" stroke="#8C8C8C" stroke-width="0.75"/>

      <!-- Vertical right vernier ticks (every 24px from 28 downward to 388) -->
      <path d="M 532 52 H 527.5 M 532 76 H 525.5 M 532 100 H 527.5 M 532 124 H 524 M 532 148 H 527.5 M 532 172 H 525.5 M 532 232 H 527.5 M 532 256 H 525.5 M 532 280 H 527.5 M 532 304 H 524 M 532 328 H 527.5 M 532 352 H 525.5 M 532 376 H 527.5" stroke="#D4D4D4" stroke-width="0.75"/>
      <path d="M 532 124 H 536 M 532 304 H 536" stroke="#8C8C8C" stroke-width="0.75"/>

      <!-- Minimal Swiss monograph coordinate indices -->
      <text x="524" y="21" text-anchor="end" fill="#8C8C8C" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="1.8">00 · DATUM</text>
      <text x="378" y="21" text-anchor="end" fill="#8C8C8C" fill-opacity="0.85" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.5">X-148</text>
      <text x="523" y="203" text-anchor="end" fill="#8C8C8C" fill-opacity="0.85" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.5">Y-180</text>
      <text x="523" y="399" text-anchor="end" fill="#8C8C8C" fill-opacity="0.7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.5">01 / BAMBOO</text>
    </g>

    <!-- Precision Swiss crosshairs -->
    <g transform="translate(532, 28)"><g class="mn-reticle-pop mn-ret-1"><use href="#mn-def-reticle"/></g></g>
    <g transform="translate(384, 28)"><g class="mn-reticle-pop mn-ret-2"><use href="#mn-def-reticle"/></g></g>
    <g transform="translate(532, 208)"><g class="mn-reticle-pop mn-ret-3"><use href="#mn-def-reticle"/></g></g>
    <g transform="translate(384, 188)">
      <g class="mn-reticle-pop mn-ret-4">
        <line x1="-4" y1="0" x2="4" y2="0" stroke="#D4D4D4" stroke-width="0.75"/>
        <line x1="0" y1="-4" x2="0" y2="4" stroke="#D4D4D4" stroke-width="0.75"/>
      </g>
    </g>
  </g>

  <!-- ==================== LAYER 2: SUMI-E INK BAMBOO CANOPY (MULTI-STAGE GROWTH + SUBTLE BREEZE) ==================== -->
  <g class="mn-breeze-canopy">

    <!-- 2A. Distant Background Mist Culm & Far Shadow Foliage (Depth Layer) -->
    <g mask="url(#mn-mask-culm-far)">
      <path d="M 568 114.2 Q 511 94.2, 457 78.6 L 455 81.6 Q 510 97.6, 567 118.2 Z" fill="url(#mn-ink-far)"/>
      <path d="M 453 77.6 Q 396 61.8, 341 50.8 L 339.6 53.3 Q 395 64.6, 451.8 80.5 Z" fill="url(#mn-ink-far)"/>
      <path d="M 337 50.2 Q 288 42.2, 240 37.3 L 239.6 39.1 Q 287.5 44.3, 336.2 52.4 Z" fill="url(#mn-ink-far)"/>
    </g>
    <path class="mn-twig-draw mn-tw-f1" pathLength="1" d="M 340 52 Q 308 66, 276 74" stroke="#8C8C8C" stroke-opacity="0.38" stroke-width="0.95" stroke-linecap="round"/>
    <!-- Distant mist shadow bamboo leaf cluster -->
    <g transform="translate(340, 52) rotate(-166)">
      <g class="mn-leaf-unfurl mn-lf-f1"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(338, 53) rotate(154)">
      <g class="mn-leaf-unfurl mn-lf-f2"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(276, 74) rotate(148)">
      <g class="mn-leaf-unfurl mn-lf-f3"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(240, 38) rotate(168)">
      <g class="mn-leaf-unfurl mn-lf-f3"><use href="#mn-def-leaf-mist"/></g>
    </g>

    <!-- 2B. Mid-ground Charcoal Bamboo Culm (Graceful Vertical-Right Sweep: 566,172 -> 352,416) -->
    <g mask="url(#mn-mask-culm-mid)">
      <!-- Internode M1 (parallel normal offset for crisp bamboo body) -->
      <path d="M 564.2 170.2 Q 530.4 204.2, 496.8 238.6 L 499.9 241.5 Q 533.5 207.2, 567.6 173.5 Z" fill="url(#mn-ink-mid)"/>
      <!-- Internode M2 (authentic 2px sumi bamboo node gap) -->
      <path d="M 494.6 241 Q 462.8 274.8, 433 308.8 L 435.8 311.3 Q 465.6 277.4, 497.5 243.7 Z" fill="url(#mn-ink-mid)"/>
      <!-- Internode M3 -->
      <path d="M 430.9 311.2 Q 404.9 343, 381.1 375.2 L 383.5 377.1 Q 407.4 345, 433.5 313.4 Z" fill="url(#mn-ink-mid)"/>
      <!-- Internode M4 (tapered distal bamboo tip) -->
      <path d="M 379.4 377.6 Q 365.4 397.4, 351.4 415.5 L 353 416.8 Q 367.2 398.8, 381.5 379.2 Z" fill="url(#mn-ink-mid)"/>
    </g>

    <!-- Charcoal Culm Nodal Rings (竹节横契) -->
    <g transform="translate(497.5, 240.5) rotate(44)">
      <g class="mn-node-ring mn-nr-m1">
        <path d="M -1.2 -3.8 Q 0.8 0, -1.2 3.8" stroke="#595959" stroke-width="1.25" stroke-linecap="round"/>
      </g>
    </g>
    <g transform="translate(433.8, 310.5) rotate(47)">
      <g class="mn-node-ring mn-nr-m2">
        <path d="M -1.1 -3.3 Q 0.7 0, -1.1 3.3" stroke="#595959" stroke-width="1.15" stroke-linecap="round"/>
      </g>
    </g>
    <g transform="translate(381.8, 376.4) rotate(51)">
      <g class="mn-node-ring mn-nr-m3">
        <path d="M -1 -2.8 Q 0.6 0, -1 2.8" stroke="#595959" stroke-width="1.05" stroke-linecap="round"/>
      </g>
    </g>

    <!-- Mid Culm Side Twigs & Foliage -->
    <path class="mn-twig-draw mn-tw-m1" pathLength="1" d="M 497 241 C 478 252, 462 258, 442 262" stroke="#595959" stroke-opacity="0.78" stroke-width="1.1" stroke-linecap="round"/>
    <path class="mn-twig-draw mn-tw-m2" pathLength="1" d="M 433 311 C 446 328, 456 344, 466 364" stroke="#595959" stroke-opacity="0.72" stroke-width="1" stroke-linecap="round"/>

    <g transform="translate(442, 262) rotate(148)">
      <g class="mn-leaf-unfurl mn-lf-m1"><use href="#mn-def-leaf-md"/></g>
    </g>
    <g transform="translate(444, 261) rotate(118)">
      <g class="mn-leaf-unfurl mn-lf-m2"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(466, 364) rotate(68)">
      <g class="mn-breeze-tip-b">
        <g class="mn-leaf-unfurl mn-lf-m3"><use href="#mn-def-leaf-md"/></g>
      </g>
    </g>
    <g transform="translate(465, 362) rotate(102)">
      <g class="mn-leaf-unfurl mn-lf-m4"><use href="#mn-def-leaf-slender"/></g>
    </g>
    <g transform="translate(352, 416) rotate(122)">
      <g class="mn-breeze-tip-a">
        <g class="mn-leaf-unfurl mn-lf-m5"><use href="#mn-def-leaf-md"/></g>
      </g>
    </g>

    <!-- 2C. Foreground Dense Sumi Hero Bamboo Culm (568,54 -> 202,234 across 5 sculpted internodes) -->
    <g mask="url(#mn-mask-culm-hero)">
      <!-- Internode H1 (slightly concave bone-stroke waist, flaring subtly at nodes) -->
      <path d="M 570 50.2 Q 533 64.2, 497.4 79.4 L 495.2 84.8 Q 531.5 69.8, 567.8 57.2 Z" fill="url(#mn-ink-hero)"/>
      <!-- Internode H2 -->
      <path d="M 493.8 81 Q 459.4 96.2, 425.2 112.8 L 423.2 117.6 Q 458.2 101, 491.8 86 Z" fill="url(#mn-ink-hero)"/>
      <!-- Internode H3 -->
      <path d="M 421.8 114.5 Q 386.6 132.4, 353 150.1 L 351.2 154.3 Q 385.5 136.5, 420 118.9 Z" fill="url(#mn-ink-hero)"/>
      <!-- Internode H4 -->
      <path d="M 349.8 151.8 Q 314.6 170.6, 280.8 189.4 L 279.3 192.9 Q 313.6 174.1, 348.2 155.6 Z" fill="url(#mn-ink-hero)"/>
      <!-- Internode H5 (tapers to crisp calligraphic tip) -->
      <path d="M 277.8 191 Q 239.6 212.2, 202.2 233.3 L 201.4 235.1 Q 239 214.8, 276.6 194.1 Z" fill="url(#mn-ink-hero)"/>
      <!-- Subtle upper paper-light sheen along culm spine -->
      <path d="M 564 52.8 Q 496 81, 424 114.6 Q 352 151.5, 280 190.8" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="0.85" stroke-linecap="round"/>
    </g>

    <!-- Foreground Sumi Bamboo Nodal Crescent Clasps (浓墨抱节契纹) -->
    <g transform="translate(494.6, 82.6) rotate(24)">
      <g class="mn-node-ring mn-nr-1">
        <path d="M -1.5 -4.6 Q 1.1 0, -1.5 4.6" stroke="#141414" stroke-width="1.45" stroke-linecap="round"/>
        <circle cx="0.6" cy="-4.2" r="0.7" fill="#141414"/>
        <circle cx="0.6" cy="4.2" r="0.7" fill="#141414"/>
      </g>
    </g>
    <g transform="translate(422.6, 115.6) rotate(26)">
      <g class="mn-node-ring mn-nr-2">
        <path d="M -1.4 -4.2 Q 1 0, -1.4 4.2" stroke="#141414" stroke-width="1.35" stroke-linecap="round"/>
        <circle cx="0.5" cy="-3.8" r="0.65" fill="#141414"/>
        <circle cx="0.5" cy="3.8" r="0.65" fill="#141414"/>
      </g>
    </g>
    <g transform="translate(350.6, 152.6) rotate(28)">
      <g class="mn-node-ring mn-nr-3">
        <path d="M -1.3 -3.7 Q 0.9 0, -1.3 3.7" stroke="#141414" stroke-width="1.25" stroke-linecap="round"/>
      </g>
    </g>
    <g transform="translate(278.6, 191.6) rotate(29)">
      <g class="mn-node-ring mn-nr-4">
        <path d="M -1.1 -3.2 Q 0.8 0, -1.1 3.2" stroke="#141414" stroke-width="1.15" stroke-linecap="round"/>
      </g>
    </g>

    <!-- Whip-like Staghorn Bamboo Side Twigs (鹿角劲枝) -->
    <!-- Twig H-A (upward-left from Node 1 at 494, 83) -->
    <path class="mn-twig-draw mn-tw-1" pathLength="1" d="M 494 82 C 470 74, 448 70, 420 70" stroke="#141414" stroke-opacity="0.86" stroke-width="1.25" stroke-linecap="round"/>
    <!-- Twig H-B (downward-left from Node 2 at 422, 116) -->
    <path class="mn-twig-draw mn-tw-2" pathLength="1" d="M 422 116 C 410 138, 398 158, 382 178 C 372 190, 362 200, 350 210" stroke="#141414" stroke-opacity="0.84" stroke-width="1.2" stroke-linecap="round"/>
    <path class="mn-twig-draw mn-tw-2" pathLength="1" d="M 382 178 C 392 192, 400 206, 406 222" stroke="#595959" stroke-opacity="0.78" stroke-width="0.95" stroke-linecap="round"/>
    <!-- Twig H-C (upward-left from Node 3 at 350, 153) -->
    <path class="mn-twig-draw mn-tw-3" pathLength="1" d="M 350 152 C 324 146, 300 143, 272 144" stroke="#141414" stroke-opacity="0.82" stroke-width="1.1" stroke-linecap="round"/>
    <!-- Twig H-D (distal tip fork from Node 4 at 278, 192) -->
    <path class="mn-twig-draw mn-tw-4" pathLength="1" d="M 278 192 C 266 210, 252 228, 236 246" stroke="#141414" stroke-opacity="0.78" stroke-width="1" stroke-linecap="round"/>

    <!-- ==================== FOREGROUND "GE-ZI & JIE-ZI" BAMBOO LEAF CLUSTERS (攒三聚五破节斜展) ==================== -->
    <!-- Cluster 1 (at Twig H-A tip 420, 70: crisp 3-blade "个" motif) -->
    <g transform="translate(420, 70) rotate(162)">
      <g class="mn-leaf-unfurl mn-lf-1"><use href="#mn-def-leaf-lg"/></g>
    </g>
    <g transform="translate(422, 70) rotate(132)">
      <g class="mn-leaf-unfurl mn-lf-2"><use href="#mn-def-leaf-md"/></g>
    </g>
    <g transform="translate(421, 69) rotate(-172)">
      <g class="mn-leaf-unfurl mn-lf-3"><use href="#mn-def-leaf-slender"/></g>
    </g>

    <!-- Cluster 2 (at Twig H-B mid & tip 350, 210 + 406, 222: lush 4-blade "介" motif + mist shadow) -->
    <g transform="translate(354, 208) rotate(148)">
      <g class="mn-leaf-unfurl mn-lf-4"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(350, 210) rotate(136)">
      <g class="mn-leaf-unfurl mn-lf-4"><use href="#mn-def-leaf-lg"/></g>
    </g>
    <g transform="translate(351, 209) rotate(108)">
      <g class="mn-leaf-unfurl mn-lf-5"><use href="#mn-def-leaf-md"/></g>
    </g>
    <g transform="translate(352, 210) rotate(164)">
      <g class="mn-leaf-unfurl mn-lf-6"><use href="#mn-def-leaf-slender"/></g>
    </g>
    <g transform="translate(406, 222) rotate(82)">
      <g class="mn-breeze-tip-b">
        <g class="mn-leaf-unfurl mn-lf-6"><use href="#mn-def-leaf-md"/></g>
      </g>
    </g>
    <g transform="translate(405, 220) rotate(112)">
      <g class="mn-leaf-unfurl mn-lf-5"><use href="#mn-def-leaf-slender"/></g>
    </g>

    <!-- Cluster 3 (at Twig H-C tip 272, 144: poised horizontal-downward sweep) -->
    <g transform="translate(274, 145) rotate(166)">
      <g class="mn-leaf-unfurl mn-lf-7"><use href="#mn-def-leaf-mist"/></g>
    </g>
    <g transform="translate(272, 144) rotate(152)">
      <g class="mn-leaf-unfurl mn-lf-7"><use href="#mn-def-leaf-lg"/></g>
    </g>
    <g transform="translate(274, 144) rotate(124)">
      <g class="mn-leaf-unfurl mn-lf-8"><use href="#mn-def-leaf-md"/></g>
    </g>
    <g transform="translate(273, 143) rotate(-176)">
      <g class="mn-leaf-unfurl mn-lf-9"><use href="#mn-def-leaf-slender"/></g>
    </g>

    <!-- Cluster 4 (Distal Hero Tip 202, 234 & Side Fork 236, 246: subtle ambient breeze blades) -->
    <g transform="translate(236, 246) rotate(126)">
      <g class="mn-breeze-tip-b">
        <g class="mn-leaf-unfurl mn-lf-9"><use href="#mn-def-leaf-md"/></g>
      </g>
    </g>
    <g transform="translate(237, 245) rotate(98)">
      <g class="mn-leaf-unfurl mn-lf-10"><use href="#mn-def-leaf-slender"/></g>
    </g>
    <g transform="translate(202, 234) rotate(148)">
      <g class="mn-breeze-tip-a">
        <g class="mn-leaf-unfurl mn-lf-10"><use href="#mn-def-leaf-lg"/></g>
      </g>
    </g>
    <g transform="translate(204, 233) rotate(172)">
      <g class="mn-breeze-tip-a">
        <g class="mn-leaf-unfurl mn-lf-11"><use href="#mn-def-leaf-slender"/></g>
      </g>
    </g>
  </g>
</svg>`;
