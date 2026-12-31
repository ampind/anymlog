/**
 * Built-in porch entrance artwork for `velvet-dusk` (暮霭幽紫 · 深空弯月星轨 × 紫藤光丝流萤).
 * Pure SVG + CSS @keyframes, zero JS, zero CSS blur(), Safari/Chrome 100% identical.
 * Strict palette (ZERO yellow/gold/amber): #0E0B16 / #C4B5FD / #A78BFA / #EEEAF8 / #322A4D.
 */

export const VELVET_DUSK_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 490" fill="none" class="w-full h-full overflow-visible">
  <defs>
    <!-- Pure radial/linear SVG gradients for moonlight aura & violet nebula (zero CSS blur, zero gold/yellow) -->
    <radialGradient id="vd-nebula-sky" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#322A4D" stop-opacity="0.52"/>
      <stop offset="52%" stop-color="#322A4D" stop-opacity="0.18"/>
      <stop offset="82%" stop-color="#322A4D" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="#0E0B16" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vd-moon-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#EEEAF8" stop-opacity="0.28"/>
      <stop offset="36%" stop-color="#C4B5FD" stop-opacity="0.14"/>
      <stop offset="70%" stop-color="#A78BFA" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="#0E0B16" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="vd-moon-body" x1="396" y1="78" x2="436" y2="134" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EEEAF8" stop-opacity="0.96"/>
      <stop offset="58%" stop-color="#C4B5FD" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#A78BFA" stop-opacity="0.76"/>
    </linearGradient>
    <linearGradient id="vd-trail-silver" x1="556" y1="16" x2="156" y2="262" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#322A4D" stop-opacity="0.15"/>
      <stop offset="30%" stop-color="#C4B5FD" stop-opacity="0.46"/>
      <stop offset="64%" stop-color="#EEEAF8" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#322A4D" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="vd-trail-lilac" x1="558" y1="92" x2="224" y2="368" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#322A4D" stop-opacity="0.1"/>
      <stop offset="38%" stop-color="#A78BFA" stop-opacity="0.42"/>
      <stop offset="74%" stop-color="#C4B5FD" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#0E0B16" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="vd-vine-silk" x1="0" y1="0" x2="0" y2="340" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#322A4D" stop-opacity="0.55"/>
      <stop offset="35%" stop-color="#C4B5FD" stop-opacity="0.58"/>
      <stop offset="78%" stop-color="#A78BFA" stop-opacity="0.44"/>
      <stop offset="100%" stop-color="#C4B5FD" stop-opacity="0.16"/>
    </linearGradient>
    <radialGradient id="vd-blossom-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#C4B5FD" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="#A78BFA" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0E0B16" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="vd-petal-lavender" x1="0" y1="0" x2="0" y2="14" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#EEEAF8" stop-opacity="0.88"/>
      <stop offset="52%" stop-color="#C4B5FD" stop-opacity="0.76"/>
      <stop offset="100%" stop-color="#A78BFA" stop-opacity="0.48"/>
    </linearGradient>
    <radialGradient id="vd-star-aura" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#EEEAF8" stop-opacity="0.45"/>
      <stop offset="45%" stop-color="#C4B5FD" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#0E0B16" stop-opacity="0"/>
    </radialGradient>

    <!-- Reusable wisteria light-cluster & celestial star primitives (origin 0,0) -->
    <!-- 1. Upper full wisteria luminous floret pair -->
    <g id="vd-def-floret-lg">
      <circle cx="0" cy="6" r="14" fill="url(#vd-blossom-glow)"/>
      <path d="M 0 0 C -5.4 2.4, -7.2 8.8, -2.6 12.6 C -0.8 14, 0 12.4, 0 10.2 C 0 12.4, 0.8 14, 2.6 12.6 C 7.2 8.8, 5.4 2.4, 0 0 Z" fill="url(#vd-petal-lavender)"/>
      <path d="M -0.8 1.4 C -6.8 3.6, -8.4 7.8, -4.8 10.4 C -2.4 9.2, -1.2 5.6, -0.8 1.4 Z" fill="#C4B5FD" fill-opacity="0.45"/>
      <path d="M 0.8 1.4 C 6.8 3.6, 8.4 7.8, 4.8 10.4 C 2.4 9.2, 1.2 5.6, 0.8 1.4 Z" fill="#C4B5FD" fill-opacity="0.45"/>
      <circle cx="0" cy="2.2" r="1.2" fill="#EEEAF8" fill-opacity="0.92"/>
    </g>

    <!-- 2. Mid translucent lilac wisteria floret -->
    <g id="vd-def-floret-md">
      <circle cx="0" cy="5" r="10.5" fill="url(#vd-blossom-glow)"/>
      <path d="M 0 0 C -4.1 2, -5.3 6.8, -1.9 9.8 C -0.5 10.8, 0.5 10.8, 1.9 9.8 C 5.3 6.8, 4.1 2, 0 0 Z" fill="url(#vd-petal-lavender)"/>
      <circle cx="0" cy="1.8" r="0.95" fill="#EEEAF8" fill-opacity="0.86"/>
    </g>

    <!-- 3. Distal pearl-drop wisteria bud -->
    <g id="vd-def-floret-bud">
      <circle cx="0" cy="3.5" r="7.5" fill="url(#vd-blossom-glow)"/>
      <path d="M 0 0 C -2.5 1.6, -2.9 5.2, 0 7.2 C 2.9 5.2, 2.5 1.6, 0 0 Z" fill="#C4B5FD" fill-opacity="0.78"/>
      <circle cx="0" cy="3.8" r="0.85" fill="#EEEAF8" fill-opacity="0.9"/>
    </g>

    <!-- 4. Sculpted 4-pointed silver-lavender celestial star -->
    <g id="vd-def-star-lg">
      <circle cx="0" cy="0" r="14" fill="url(#vd-star-aura)"/>
      <path d="M 0 -9.5 C 0.55 -2.4, 2.4 -0.55, 9.5 0 C 2.4 0.55, 0.55 2.4, 0 9.5 C -0.55 2.4, -2.4 0.55, -9.5 0 C -2.4 -0.55, -0.55 -2.4, 0 -9.5 Z" fill="#EEEAF8" fill-opacity="0.94"/>
      <path d="M -3.4 -3.4 L 3.4 3.4 M 3.4 -3.4 L -3.4 3.4" stroke="#C4B5FD" stroke-opacity="0.48" stroke-width="0.65" stroke-linecap="round"/>
    </g>

    <g id="vd-def-star-sm">
      <circle cx="0" cy="0" r="8.5" fill="url(#vd-star-aura)"/>
      <path d="M 0 -5.6 C 0.35 -1.4, 1.4 -0.35, 5.6 0 C 1.4 0.35, 0.35 1.4, 0 5.6 C -0.35 1.4, -1.4 0.35, -5.6 0 C -1.4 -0.35, -0.35 -1.4, 0 -5.6 Z" fill="#EEEAF8" fill-opacity="0.88"/>
    </g>
  </defs>

  <style>
    /* Stage 1: Gossamer star-trail arcs sweeping obliquely from top-right (80ms - 1650ms) */
    .vd-sky-fade {
      opacity: 0;
      animation: vdFadeTo 1400ms ease-out 60ms forwards;
    }
    .vd-trail-draw {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: vdStrokeDraw 1520ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .vd-tr-1 { animation-delay: 90ms; }
    .vd-tr-2 { animation-delay: 260ms; animation-duration: 1640ms; }
    .vd-tr-3 { animation-delay: 420ms; animation-duration: 1580ms; }
    .vd-trail-dotted {
      opacity: 0;
      animation: vdFadeTo 1200ms ease-out 480ms forwards;
    }

    /* Stage 2: Slender silver crescent moon & radial silver aura (520ms - 2100ms) */
    .vd-moon-aura {
      opacity: 0;
      transform-origin: 0 0;
      animation: vdAuraSwell 1450ms cubic-bezier(0.22, 1, 0.36, 1) 520ms forwards;
    }
    .vd-moon-crescent {
      opacity: 0;
      transform-origin: 0 0;
      animation: vdMoonRise 1260ms cubic-bezier(0.22, 1, 0.36, 1) 640ms forwards;
    }

    /* Stage 3: 3 draping wisteria light-tendrils & cascading lavender florets (980ms - 3350ms) */
    .vd-vine-line {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: vdStrokeDraw 1380ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .vd-vn-1 { animation-delay: 960ms; }
    .vd-vn-2 { animation-delay: 1180ms; }
    .vd-vn-3 { animation-delay: 1380ms; }

    .vd-floret-bloom {
      opacity: 0;
      transform-origin: 0 0;
      animation: vdFloretOpen 860ms cubic-bezier(0.2, 0.95, 0.3, 1) forwards;
    }
    .vd-fl-1 { animation-delay: 1340ms; }
    .vd-fl-2 { animation-delay: 1460ms; }
    .vd-fl-3 { animation-delay: 1580ms; }
    .vd-fl-4 { animation-delay: 1700ms; }
    .vd-fl-5 { animation-delay: 1820ms; }
    .vd-fl-6 { animation-delay: 1940ms; }
    .vd-fl-7 { animation-delay: 2060ms; }
    .vd-fl-8 { animation-delay: 2180ms; }
    .vd-fl-9 { animation-delay: 2300ms; }

    /* Stage 4: Four-pointed stars sequential ignition, breathing & drifting silver stardust */
    .vd-star-appear {
      opacity: 0;
      transform-origin: 0 0;
      animation: vdStarIgnite 780ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .vd-st-1 { animation-delay: 1840ms; }
    .vd-st-2 { animation-delay: 2040ms; }
    .vd-st-3 { animation-delay: 2240ms; }
    .vd-st-4 { animation-delay: 2420ms; }
    .vd-st-5 { animation-delay: 2600ms; }
    .vd-st-6 { animation-delay: 2760ms; }

    .vd-star-twinkle-a {
      transform-origin: 0 0;
      animation: vdTwinkleA 4.8s ease-in-out 2800ms infinite;
    }
    .vd-star-twinkle-b {
      transform-origin: 0 0;
      animation: vdTwinkleB 6.2s ease-in-out 3300ms infinite;
    }
    .vd-star-twinkle-c {
      transform-origin: 0 0;
      animation: vdTwinkleA 5.5s ease-in-out 3900ms infinite;
    }

    .vd-tendril-sway-a {
      transform-origin: 0 0;
      animation: vdSilkSwayA 12.6s ease-in-out 2600ms infinite;
    }
    .vd-tendril-sway-b {
      transform-origin: 0 0;
      animation: vdSilkSwayB 14.8s ease-in-out 3000ms infinite;
    }

    .vd-stardust-mote-1 {
      opacity: 0;
      animation: vdMoteDriftA 11.2s ease-in-out 3100ms infinite;
    }
    .vd-stardust-mote-2 {
      opacity: 0;
      animation: vdMoteDriftB 13.6s ease-in-out 5400ms infinite;
    }
    .vd-stardust-mote-3 {
      opacity: 0;
      animation: vdMoteDriftA 12.4s ease-in-out 7800ms infinite;
    }

    @keyframes vdStrokeDraw {
      to { stroke-dashoffset: 0; }
    }
    @keyframes vdFadeTo {
      to { opacity: 1; }
    }
    @keyframes vdAuraSwell {
      0% { opacity: 0; transform: scale(0.72); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes vdMoonRise {
      0% { opacity: 0; transform: scale(0.86) rotate(-8deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes vdFloretOpen {
      0% { opacity: 0; transform: scale(0.18) translateY(-3px); }
      74% { opacity: 0.96; transform: scale(1.05) translateY(0px); }
      100% { opacity: 1; transform: scale(1) translateY(0px); }
    }
    @keyframes vdStarIgnite {
      0% { opacity: 0; transform: scale(0.15) rotate(-18deg); }
      72% { opacity: 1; transform: scale(1.12) rotate(0deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes vdTwinkleA {
      0%, 100% { opacity: 0.95; transform: scale(1); }
      50% { opacity: 0.38; transform: scale(0.78); }
    }
    @keyframes vdTwinkleB {
      0%, 100% { opacity: 0.88; transform: scale(1); }
      50% { opacity: 0.32; transform: scale(0.74); }
    }
    @keyframes vdSilkSwayA {
      0%, 100% { transform: rotate(0deg); }
      45% { transform: rotate(1.15deg); }
      80% { transform: rotate(-0.75deg); }
    }
    @keyframes vdSilkSwayB {
      0%, 100% { transform: rotate(0deg); }
      40% { transform: rotate(-1.05deg); }
      78% { transform: rotate(0.82deg); }
    }
    @keyframes vdMoteDriftA {
      0% { opacity: 0; transform: translate(0px, 0px) scale(0.7); }
      20% { opacity: 0.85; transform: translate(-12px, 24px) scale(1); }
      65% { opacity: 0.58; transform: translate(-34px, 74px) scale(0.92); }
      100% { opacity: 0; transform: translate(-54px, 116px) scale(0.65); }
    }
    @keyframes vdMoteDriftB {
      0% { opacity: 0; transform: translate(0px, 0px) scale(0.65); }
      24% { opacity: 0.76; transform: translate(-16px, 28px) scale(0.96); }
      70% { opacity: 0.48; transform: translate(-42px, 84px) scale(0.88); }
      100% { opacity: 0; transform: translate(-64px, 128px) scale(0.6); }
    }

    @media (prefers-reduced-motion: reduce) {
      .vd-trail-draw, .vd-vine-line {
        animation: none !important;
        stroke-dashoffset: 0 !important;
      }
      .vd-sky-fade, .vd-trail-dotted, .vd-moon-aura, .vd-moon-crescent, .vd-floret-bloom, .vd-star-appear {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .vd-star-twinkle-a, .vd-star-twinkle-b, .vd-star-twinkle-c, .vd-tendril-sway-a, .vd-tendril-sway-b {
        animation: none !important;
        transform: none !important;
      }
      .vd-stardust-mote-1, .vd-stardust-mote-2, .vd-stardust-mote-3 {
        animation: none !important;
        opacity: 0.55 !important;
      }
    }
  </style>

  <!-- ==================== STAGE 1: DEEP VIOLET NEBULA & GOSSAMER STAR TRAILS ==================== -->
  <g aria-hidden="true">
    <!-- Subtle radial velvet-violet nebula wash (circular radial dropoff, zero bounding edge) -->
    <circle class="vd-sky-fade" cx="448" cy="86" r="324" fill="url(#vd-nebula-sky)"/>

    <!-- Primary & secondary oblique celestial star-trail arcs -->
    <path class="vd-trail-draw vd-tr-1" pathLength="1" d="M 556 18 C 462 46, 348 106, 252 184 C 208 219, 174 252, 146 286" stroke="url(#vd-trail-silver)" stroke-width="1.05" stroke-linecap="round"/>
    <path class="vd-trail-draw vd-tr-2" pathLength="1" d="M 558 92 C 476 132, 384 198, 304 278 C 268 314, 240 348, 218 380" stroke="url(#vd-trail-lilac)" stroke-width="0.9" stroke-linecap="round"/>
    <path class="vd-trail-draw vd-tr-3" pathLength="1" d="M 484 6 C 402 36, 312 88, 234 154" stroke="#C4B5FD" stroke-opacity="0.22" stroke-width="0.75" stroke-linecap="round"/>

    <!-- Fine dotted sidereal harmonic orbit -->
    <path class="vd-trail-dotted" d="M 554 54 C 464 88, 362 152, 274 234" stroke="#EEEAF8" stroke-opacity="0.24" stroke-width="0.8" stroke-dasharray="1.6 6.4" stroke-linecap="round"/>
  </g>

  <!-- ==================== STAGE 2: SLENDER CRESCENT MOON & LAYERED COOL SILVER AURA ==================== -->
  <g transform="translate(408, 114)" aria-hidden="true">
    <!-- Multi-stop radial moonlight halo (zero CSS blur) -->
    <g class="vd-moon-aura">
      <circle cx="0" cy="0" r="96" fill="url(#vd-moon-halo)"/>
      <circle cx="-2" cy="2" r="46" fill="url(#vd-moon-halo)"/>
    </g>
    <!-- Razor-slender silver crescent moon + faint violet earthshine rim -->
    <g class="vd-moon-crescent">
      <circle cx="0" cy="0" r="25.5" stroke="#C4B5FD" stroke-opacity="0.14" stroke-width="0.65"/>
      <path d="M -8 -24.2 A 25.5 25.5 0 1 0 21.8 13.2 A 21.2 21.2 0 1 1 -8 -24.2 Z" fill="url(#vd-moon-body)" stroke="#EEEAF8" stroke-opacity="0.72" stroke-width="0.75" stroke-linejoin="round"/>
    </g>
  </g>

  <!-- ==================== STAGE 3: 3 WEIGHTLESS WISTERIA LIGHT-RACEMES (紫藤光丝垂蔓) ==================== -->
  <!-- Tendril 1 (Rightmost lush conical wisteria raceme from 518, 0 -> 504, 342) -->
  <g transform="translate(518, 0)" aria-hidden="true">
    <g class="vd-tendril-sway-a">
      <path class="vd-vine-line vd-vn-1" pathLength="1" d="M 0 0 C -3 78, -12 164, -9 248 C -7 288, -10 318, -13 344" stroke="url(#vd-vine-silk)" stroke-width="1" stroke-linecap="round"/>
      <!-- Alternating left/right pedicels & tapered wisteria blossom cone -->
      <g transform="translate(-11, 46) rotate(12)"><g class="vd-floret-bloom vd-fl-1"><path d="M 9 -8 Q 4 -4, 0 0" stroke="#C4B5FD" stroke-opacity="0.46" stroke-width="0.7"/><use href="#vd-def-floret-lg"/></g></g>
      <g transform="translate(8, 54) rotate(-10)"><g class="vd-floret-bloom vd-fl-1"><path d="M -10 -8 Q -4 -4, 0 0" stroke="#C4B5FD" stroke-opacity="0.46" stroke-width="0.7"/><use href="#vd-def-floret-lg"/></g></g>
      <g transform="translate(-14, 82) rotate(10)"><g class="vd-floret-bloom vd-fl-2"><path d="M 10 -7 Q 4 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.44" stroke-width="0.65"/><use href="#vd-def-floret-lg"/></g></g>
      <g transform="translate(6, 92) rotate(-9)"><g class="vd-floret-bloom vd-fl-2"><path d="M -11 -7 Q -4 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.44" stroke-width="0.65"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-16, 120) rotate(8)"><g class="vd-floret-bloom vd-fl-3"><path d="M 8 -6 Q 3 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.4" stroke-width="0.6"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(2, 132) rotate(-8)"><g class="vd-floret-bloom vd-fl-3"><path d="M -9 -6 Q -3 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.4" stroke-width="0.6"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-17, 158) rotate(7)"><g class="vd-floret-bloom vd-fl-4"><path d="M 7 -5 Q 3 -2, 0 0" stroke="#A78BFA" stroke-opacity="0.42" stroke-width="0.58"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-1, 172) rotate(-6)"><g class="vd-floret-bloom vd-fl-5"><path d="M -8 -5 Q -3 -2, 0 0" stroke="#A78BFA" stroke-opacity="0.4" stroke-width="0.55"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-16, 202) rotate(5)"><g class="vd-floret-bloom vd-fl-5"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-4, 222) rotate(-4)"><g class="vd-floret-bloom vd-fl-6"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-14, 252) rotate(3)"><g class="vd-floret-bloom vd-fl-7"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-7, 282) rotate(-2)"><g class="vd-floret-bloom vd-fl-8"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-12, 312) scale(0.86)"><g class="vd-floret-bloom vd-fl-8"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-13, 338) scale(0.72)"><g class="vd-floret-bloom vd-fl-9"><use href="#vd-def-floret-bud"/></g></g>
    </g>
  </g>

  <!-- Tendril 2 (Mid-right wisteria light-raceme framing the crescent moon: 468, 0 -> 458, 256) -->
  <g transform="translate(468, 0)" aria-hidden="true">
    <g class="vd-tendril-sway-b">
      <path class="vd-vine-line vd-vn-2" pathLength="1" d="M 0 0 C -2 62, 3 128, -4 192 C -7 218, -9 238, -11 258" stroke="url(#vd-vine-silk)" stroke-width="0.88" stroke-linecap="round"/>
      <g transform="translate(-9, 36) rotate(10)"><g class="vd-floret-bloom vd-fl-2"><path d="M 8 -6 Q 3 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.44" stroke-width="0.62"/><use href="#vd-def-floret-lg"/></g></g>
      <g transform="translate(8, 46) rotate(-10)"><g class="vd-floret-bloom vd-fl-2"><path d="M -9 -6 Q -3 -3, 0 0" stroke="#C4B5FD" stroke-opacity="0.44" stroke-width="0.62"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-8, 76) rotate(8)"><g class="vd-floret-bloom vd-fl-3"><path d="M 8 -5 Q 3 -2, 0 0" stroke="#C4B5FD" stroke-opacity="0.4" stroke-width="0.58"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(7, 90) rotate(-7)"><g class="vd-floret-bloom vd-fl-4"><path d="M -7 -5 Q -3 -2, 0 0" stroke="#C4B5FD" stroke-opacity="0.38" stroke-width="0.55"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-8, 124) rotate(6)"><g class="vd-floret-bloom vd-fl-5"><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(4, 146) rotate(-5)"><g class="vd-floret-bloom vd-fl-5"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-9, 176) rotate(4)"><g class="vd-floret-bloom vd-fl-6"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-3, 206) rotate(-2)"><g class="vd-floret-bloom vd-fl-7"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-10, 236) scale(0.8)"><g class="vd-floret-bloom vd-fl-8"><use href="#vd-def-floret-bud"/></g></g>
    </g>
  </g>

  <!-- Tendril 3 (Upper-center delicate gossamer raceme: 348, 0 -> 338, 188) -->
  <g transform="translate(348, 0)" aria-hidden="true">
    <g class="vd-tendril-sway-a">
      <path class="vd-vine-line vd-vn-3" pathLength="1" d="M 0 0 C -4 48, -9 98, -7 146 C -6 164, -8 178, -10 190" stroke="url(#vd-vine-silk)" stroke-width="0.8" stroke-linecap="round"/>
      <g transform="translate(-9, 32) rotate(9)"><g class="vd-floret-bloom vd-fl-3"><path d="M 7 -5 Q 3 -2, 0 0" stroke="#C4B5FD" stroke-opacity="0.4" stroke-width="0.55"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(5, 44) rotate(-8)"><g class="vd-floret-bloom vd-fl-4"><path d="M -8 -5 Q -3 -2, 0 0" stroke="#C4B5FD" stroke-opacity="0.38" stroke-width="0.55"/><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-12, 74) rotate(6)"><g class="vd-floret-bloom vd-fl-4"><use href="#vd-def-floret-md"/></g></g>
      <g transform="translate(-1, 98) rotate(-5)"><g class="vd-floret-bloom vd-fl-5"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-11, 126) rotate(3)"><g class="vd-floret-bloom vd-fl-6"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-6, 154)"><g class="vd-floret-bloom vd-fl-7"><use href="#vd-def-floret-bud"/></g></g>
      <g transform="translate(-9, 178) scale(0.78)"><g class="vd-floret-bloom vd-fl-7"><use href="#vd-def-floret-bud"/></g></g>
    </g>
  </g>

  <!-- ==================== STAGE 4: FOUR-POINTED STARS & DRIFTING SILVER STARDUST ==================== -->
  <g aria-hidden="true">
    <!-- Primary four-pointed stars breathing calmly along the star trails -->
    <g transform="translate(310, 138)">
      <g class="vd-star-appear vd-st-1"><g class="vd-star-twinkle-a"><use href="#vd-def-star-lg"/></g></g>
    </g>
    <g transform="translate(432, 186)">
      <g class="vd-star-appear vd-st-2"><g class="vd-star-twinkle-b"><use href="#vd-def-star-sm"/></g></g>
    </g>
    <g transform="translate(242, 194)">
      <g class="vd-star-appear vd-st-3"><g class="vd-star-twinkle-c"><use href="#vd-def-star-sm"/></g></g>
    </g>
    <g transform="translate(376, 232)">
      <g class="vd-star-appear vd-st-4"><g class="vd-star-twinkle-a"><use href="#vd-def-star-lg" transform="scale(0.82)"/></g></g>
    </g>
    <g transform="translate(288, 292)">
      <g class="vd-star-appear vd-st-5"><g class="vd-star-twinkle-b"><use href="#vd-def-star-sm"/></g></g>
    </g>
    <g transform="translate(394, 48)">
      <g class="vd-star-appear vd-st-6"><g class="vd-star-twinkle-c"><use href="#vd-def-star-sm" transform="scale(0.78)"/></g></g>
    </g>

    <!-- Quiet background micro-stars -->
    <g class="vd-trail-dotted" fill="#EEEAF8">
      <circle cx="488" cy="72" r="1.15" fill-opacity="0.62"/>
      <circle cx="332" cy="74" r="1.05" fill-opacity="0.48"/>
      <circle cx="272" cy="116" r="0.95" fill="#C4B5FD" fill-opacity="0.55"/>
      <circle cx="446" cy="272" r="1.2" fill="#C4B5FD" fill-opacity="0.52"/>
      <circle cx="336" cy="262" r="0.95" fill-opacity="0.44"/>
      <circle cx="204" cy="232" r="1.1" fill="#A78BFA" fill-opacity="0.5"/>
    </g>

    <!-- Slowly drifting cool-silver & lavender firefly stardust motes (流萤星尘循环) -->
    <g transform="translate(496, 212)">
      <g class="vd-stardust-mote-1">
        <circle cx="0" cy="0" r="6" fill="url(#vd-star-aura)"/>
        <circle cx="0" cy="0" r="1.35" fill="#EEEAF8"/>
      </g>
    </g>
    <g transform="translate(448, 162)">
      <g class="vd-stardust-mote-2">
        <circle cx="0" cy="0" r="5.5" fill="url(#vd-blossom-glow)"/>
        <circle cx="0" cy="0" r="1.2" fill="#C4B5FD"/>
      </g>
    </g>
    <g transform="translate(352, 148)">
      <g class="vd-stardust-mote-3">
        <circle cx="0" cy="0" r="5" fill="url(#vd-star-aura)"/>
        <circle cx="0" cy="0" r="1.1" fill="#EEEAF8"/>
      </g>
    </g>
  </g>
</svg>`;
