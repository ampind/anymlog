/**
 * Built-in porch entrance artwork for `cobalt-tech` (晴空钴蓝 · 精密蓝图星象仪 × 光节点拓扑展开).
 * Pure SVG + CSS @keyframes, zero JS, zero CSS blur(), Safari/Chrome 100% identical.
 * Strict palette: #F8FAFC (surface) / #2563EB (sole tech blue) / #93C5FD / #DBEAFE / #CBD5E1.
 */

export const COBALT_TECH_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 490" fill="none" class="w-full h-full overflow-visible">
  <defs>
    <!-- Soft instrument aura & blueprint gradients (zero murky dark navy, zero CSS blur) -->
    <radialGradient id="ct-core-aura" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#DBEAFE" stop-opacity="0.76"/>
      <stop offset="48%" stop-color="#93C5FD" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#F8FAFC" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="ct-node-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.42"/>
      <stop offset="55%" stop-color="#DBEAFE" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#F8FAFC" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ct-orbit-primary" x1="180" y1="40" x2="540" y2="360" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.52"/>
      <stop offset="48%" stop-color="#2563EB" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="#93C5FD" stop-opacity="0.44"/>
    </linearGradient>
    <linearGradient id="ct-ray-cobalt" x1="476" y1="54" x2="210" y2="320" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2563EB" stop-opacity="0.62"/>
      <stop offset="62%" stop-color="#2563EB" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#93C5FD" stop-opacity="0.22"/>
    </linearGradient>
    <linearGradient id="ct-ecliptic-grad" x1="548" y1="14" x2="184" y2="352" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.2"/>
      <stop offset="45%" stop-color="#2563EB" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="#CBD5E1" stop-opacity="0.2"/>
    </linearGradient>

    <!-- Reusable precision geometric instrument node primitives (origin 0,0) -->
    <!-- A. Primary target ring + vernier brackets -->
    <g id="ct-def-node-ring">
      <circle cx="0" cy="0" r="18" fill="url(#ct-node-halo)"/>
      <path d="M -8.5 -3.5 V -8.5 H -3.5 M 3.5 -8.5 H 8.5 V -3.5 M 8.5 3.5 V 8.5 H 3.5 M -3.5 8.5 H -8.5 V 3.5" stroke="#93C5FD" stroke-width="0.85"/>
      <circle cx="0" cy="0" r="4.6" fill="#F8FAFC" stroke="#2563EB" stroke-width="1.3"/>
      <circle cx="0" cy="0" r="1.7" fill="#2563EB"/>
    </g>

    <!-- B. Rotated diamond telemetry beacon -->
    <g id="ct-def-node-diamond">
      <circle cx="0" cy="0" r="15" fill="url(#ct-node-halo)"/>
      <line x1="-9" y1="0" x2="9" y2="0" stroke="#93C5FD" stroke-width="0.75"/>
      <line x1="0" y1="-9" x2="0" y2="9" stroke="#93C5FD" stroke-width="0.75"/>
      <polygon points="0,-5.2 5.2,0 0,5.2 -5.2,0" fill="#F8FAFC" stroke="#2563EB" stroke-width="1.2"/>
      <polygon points="0,-1.9 1.9,0 0,1.9 -1.9,0" fill="#2563EB"/>
    </g>

    <!-- C. Precision crosshair survey node -->
    <g id="ct-def-node-cross">
      <circle cx="0" cy="0" r="13" fill="url(#ct-node-halo)"/>
      <circle cx="0" cy="0" r="6.2" stroke="#93C5FD" stroke-width="0.8" stroke-dasharray="2.4 2.4"/>
      <circle cx="0" cy="0" r="3.4" fill="#F8FAFC" stroke="#2563EB" stroke-width="1.15"/>
      <path d="M -8.5 0 H -4.8 M 4.8 0 H 8.5 M 0 -8.5 V -4.8 M 0 4.8 V 8.5" stroke="#2563EB" stroke-opacity="0.72" stroke-width="0.85" stroke-linecap="round"/>
    </g>
  </defs>

  <style>
    /* Stage 1: Blueprint meridian datum lines & degree scale arc (60ms - 1080ms) */
    .ct-datum-line {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: ctStrokeDraw 920ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ct-dl-1 { animation-delay: 60ms; }
    .ct-dl-2 { animation-delay: 140ms; }
    .ct-dl-3 { animation-delay: 220ms; }
    .ct-dl-4 { animation-delay: 300ms; }

    .ct-scale-fade {
      opacity: 0;
      animation: ctFadeIn 720ms ease-out 260ms forwards;
    }

    /* Stage 2: 3 concentric precision orbits + ecliptic arc staggered draw (340ms - 2100ms) */
    .ct-orbit-solid {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: ctStrokeDraw 1280ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ct-orb-outer-ref { animation-delay: 340ms; }
    .ct-orb-main { animation-delay: 520ms; }
    .ct-orb-halo { animation-delay: 620ms; }
    .ct-orb-ecliptic { animation-delay: 760ms; animation-duration: 1340ms; }

    .ct-orbit-dashed-reveal {
      opacity: 0;
      transform-origin: 0 0;
      animation: ctOrbitAppear 1120ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ct-od-vernier { animation-delay: 660ms; }
    .ct-od-inner { animation-delay: 860ms; }

    /* Stage 3: Topological rays & 5 geometric nodes sequential ignition (1260ms - 3050ms) */
    .ct-topo-ray {
      stroke-dasharray: 1;
      stroke-dashoffset: 1;
      animation: ctStrokeDraw 780ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .ct-ray-1 { animation-delay: 1340ms; }
    .ct-ray-2 { animation-delay: 1520ms; }
    .ct-ray-3 { animation-delay: 1700ms; }
    .ct-ray-4 { animation-delay: 1880ms; }
    .ct-ray-5 { animation-delay: 2040ms; }
    .ct-ray-6 { animation-delay: 2180ms; }

    .ct-node-ignite {
      opacity: 0;
      transform-origin: 0 0;
      animation: ctNodeLock 640ms cubic-bezier(0.2, 0.95, 0.3, 1) forwards;
    }
    .ct-nd-0 { animation-delay: 1180ms; }
    .ct-nd-5 { animation-delay: 1560ms; }
    .ct-nd-1 { animation-delay: 1780ms; }
    .ct-nd-3 { animation-delay: 1980ms; }
    .ct-nd-2 { animation-delay: 2160ms; }
    .ct-nd-4 { animation-delay: 2340ms; }

    .ct-label-tag {
      opacity: 0;
      animation: ctFadeIn 540ms ease-out forwards;
    }
    .ct-lb-1 { animation-delay: 1960ms; }
    .ct-lb-2 { animation-delay: 2320ms; }
    .ct-lb-3 { animation-delay: 2520ms; }

    /* Stage 4: Constant ultra-slow vernier orbit rotation + calm core instrument pulse */
    .ct-vernier-spin {
      transform-origin: 0 0;
      animation: ctSpinCw 92s linear 1800ms infinite;
    }
    .ct-inner-spin {
      transform-origin: 0 0;
      animation: ctSpinCcw 68s linear 2000ms infinite;
    }
    .ct-core-breathe {
      transform-origin: 0 0;
      animation: ctPulseCalm 4.8s ease-in-out 2400ms infinite;
    }
    .ct-node-breathe-a {
      transform-origin: 0 0;
      animation: ctNodeBreath 5.4s ease-in-out 2800ms infinite;
    }
    .ct-node-breathe-b {
      transform-origin: 0 0;
      animation: ctNodeBreath 6.2s ease-in-out 3500ms infinite;
    }

    @keyframes ctStrokeDraw {
      to { stroke-dashoffset: 0; }
    }
    @keyframes ctFadeIn {
      to { opacity: 1; }
    }
    @keyframes ctOrbitAppear {
      0% { opacity: 0; transform: scale(0.95) rotate(-8deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes ctNodeLock {
      0% { opacity: 0; transform: scale(0.25); }
      72% { opacity: 1; transform: scale(1.08); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes ctSpinCw {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes ctSpinCcw {
      from { transform: rotate(0deg); }
      to { transform: rotate(-360deg); }
    }
    @keyframes ctPulseCalm {
      0%, 100% { opacity: 0.88; transform: scale(1); }
      50% { opacity: 1; transform: scale(1.09); }
    }
    @keyframes ctNodeBreath {
      0%, 100% { opacity: 0.92; transform: scale(1); }
      50% { opacity: 1; transform: scale(1.045); }
    }

    @media (prefers-reduced-motion: reduce) {
      .ct-datum-line, .ct-orbit-solid, .ct-topo-ray {
        animation: none !important;
        stroke-dashoffset: 0 !important;
      }
      .ct-scale-fade, .ct-orbit-dashed-reveal, .ct-node-ignite, .ct-label-tag {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .ct-vernier-spin, .ct-inner-spin, .ct-core-breathe, .ct-node-breathe-a, .ct-node-breathe-b {
        animation: none !important;
        transform: none !important;
      }
    }
  </style>

  <!-- ==================== STAGE 1: ARCHITECTURAL MERIDIAN & AZIMUTH BENCHMARKS ==================== -->
  <g aria-hidden="true">
    <!-- Ambient pale ice-blue background wash around astrolabe pole (476, 54) -->
    <circle class="ct-scale-fade" cx="476" cy="54" r="142" fill="url(#ct-core-aura)"/>

    <!-- Orthogonal horizon & meridian axes through pole (476, 54) -->
    <line class="ct-datum-line ct-dl-1" pathLength="1" x1="556" y1="54" x2="108" y2="54" stroke="#CBD5E1" stroke-width="0.8"/>
    <line class="ct-datum-line ct-dl-2" pathLength="1" x1="476" y1="4" x2="476" y2="424" stroke="#CBD5E1" stroke-width="0.8"/>
    <!-- Oblique azimuth radial survey lines (22°, 48°, 71°) -->
    <line class="ct-datum-line ct-dl-3" pathLength="1" x1="476" y1="54" x2="138" y2="191" stroke="#DBEAFE" stroke-width="0.85"/>
    <line class="ct-datum-line ct-dl-3" pathLength="1" x1="476" y1="54" x2="232" y2="325" stroke="#DBEAFE" stroke-width="0.85"/>
    <line class="ct-datum-line ct-dl-4" pathLength="1" x1="476" y1="54" x2="357" y2="398" stroke="#CBD5E1" stroke-opacity="0.7" stroke-width="0.75" stroke-dasharray="3 5"/>

    <!-- Outer Blueprint Degree Reference Arc (r = 352 around 476, 54) -->
    <path class="ct-orbit-solid ct-orb-outer-ref" pathLength="1" d="M 124 54 A 352 352 0 0 0 476 406" stroke="#CBD5E1" stroke-width="0.85"/>

    <!-- Precision radial graduation ticks along r=352 & datum rulers -->
    <g class="ct-scale-fade">
      <g transform="translate(476, 54)" stroke="#93C5FD" stroke-width="0.8">
        <line x1="-352" y1="0" x2="-343" y2="0" transform="rotate(-10)"/>
        <line x1="-352" y1="0" x2="-346" y2="0" transform="rotate(-20)"/>
        <line x1="-352" y1="0" x2="-342" y2="0" transform="rotate(-30)" stroke="#2563EB" stroke-opacity="0.45"/>
        <line x1="-352" y1="0" x2="-346" y2="0" transform="rotate(-40)"/>
        <line x1="-352" y1="0" x2="-343" y2="0" transform="rotate(-50)"/>
        <line x1="-352" y1="0" x2="-342" y2="0" transform="rotate(-60)" stroke="#2563EB" stroke-opacity="0.45"/>
        <line x1="-352" y1="0" x2="-346" y2="0" transform="rotate(-70)"/>
        <line x1="-352" y1="0" x2="-343" y2="0" transform="rotate(-80)"/>
      </g>
      <!-- Horizon & Meridian micro-ticks -->
      <path d="M 416 51 V 57 M 356 51 V 57 M 296 51 V 57 M 236 51 V 57 M 176 51 V 57" stroke="#CBD5E1" stroke-width="0.8"/>
      <path d="M 473 114 H 479 M 473 174 H 479 M 473 234 H 479 M 473 294 H 479 M 473 354 H 479" stroke="#CBD5E1" stroke-width="0.8"/>
      <text x="132" y="46" fill="#93C5FD" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.6">AZ · 270°</text>
      <text x="486" y="404" fill="#93C5FD" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.6">DEC -90°</text>
    </g>
  </g>

  <!-- ==================== STAGE 2: 3 CONCENTRIC ASTROLABE ORBITS & ECLIPTIC GREAT ARC ==================== -->
  <g aria-hidden="true">
    <!-- Orbit Layer 1 (Outer Vernier Track, r = 286 around 476,54 — constant ultra-slow clockwise drift) -->
    <g transform="translate(476, 54)">
      <g class="ct-orbit-dashed-reveal ct-od-vernier">
        <g class="ct-vernier-spin">
          <circle cx="0" cy="0" r="286" stroke="#93C5FD" stroke-opacity="0.72" stroke-width="0.95" stroke-dasharray="5 7"/>
          <!-- Vernier sector callout arcs on outer track -->
          <path d="M -269 -98 A 286 286 0 0 0 -248 143" stroke="#2563EB" stroke-opacity="0.42" stroke-width="1.35"/>
          <path d="M -143 248 A 286 286 0 0 0 49 282" stroke="#2563EB" stroke-opacity="0.34" stroke-width="1.25"/>
          <!-- Orbit vernier glider markers -->
          <polygon points="-286,0 -291,-2.6 -291,2.6" fill="#2563EB" fill-opacity="0.55" transform="rotate(-36)"/>
          <polygon points="-286,0 -291,-2.6 -291,2.6" fill="#2563EB" fill-opacity="0.55" transform="rotate(-68)"/>
        </g>
      </g>
    </g>

    <!-- Orbit Layer 2 (Primary Solid Astrolabe Ring, r = 212 + Inner Ice Halo r = 205 around 476,54) -->
    <path class="ct-orbit-solid ct-orb-halo" pathLength="1" d="M 271 54 A 205 205 0 0 0 476 259" stroke="#DBEAFE" stroke-width="1.2"/>
    <circle class="ct-orbit-solid ct-orb-main" pathLength="1" cx="476" cy="54" r="212" stroke="url(#ct-orbit-primary)" stroke-width="1.2"/>

    <!-- Orbit Layer 3 (Inner Fine-Scale Ring, r = 128 & Core Ring r = 64 around 476,54) -->
    <g transform="translate(476, 54)">
      <g class="ct-orbit-dashed-reveal ct-od-inner">
        <g class="ct-inner-spin">
          <circle cx="0" cy="0" r="128" stroke="#2563EB" stroke-opacity="0.38" stroke-width="1.15" stroke-dasharray="1.6 5.4"/>
          <circle cx="0" cy="0" r="64" stroke="#93C5FD" stroke-opacity="0.68" stroke-width="0.9" stroke-dasharray="8 4 2 4"/>
        </g>
      </g>
    </g>

    <!-- Tilted Ecliptic Great-Circle Sweep intersecting primary nodes -->
    <path class="ct-orbit-solid ct-orb-ecliptic" pathLength="1" d="M 554 14 C 462 56, 368 122, 304 182 C 248 235, 212 292, 186 352" stroke="url(#ct-ecliptic-grad)" stroke-width="1.05"/>
  </g>

  <!-- ==================== STAGE 3: TOPOLOGICAL CONSTELLATION RAYS & GEOMETRIC NODES ==================== -->
  <g aria-hidden="true">
    <!-- Ultra-fine topological rays radiating from Core N0 (476, 54) -->
    <!-- Ray 1: Core N0 (476,54) -> Inner Zenith Node N5 (353, 89) -->
    <line class="ct-topo-ray ct-ray-1" pathLength="1" x1="476" y1="54" x2="353" y2="89" stroke="url(#ct-ray-cobalt)" stroke-width="0.95"/>
    <!-- Ray 2: Core N0 (476,54) -> Primary Node N1 (304, 180) -->
    <line class="ct-topo-ray ct-ray-2" pathLength="1" x1="476" y1="54" x2="304" y2="180" stroke="url(#ct-ray-cobalt)" stroke-width="1.05"/>
    <!-- Ray 3: Inner Node N5 (353,89) -> Primary Node N1 (304,180) -> Outer Diamond N2 (210,160) -->
    <polyline class="ct-topo-ray ct-ray-3" pathLength="1" points="353,89 304,180 210,160" stroke="#2563EB" stroke-opacity="0.34" stroke-width="0.85"/>
    <!-- Ray 4: Core N0 (476,54) -> Survey Crosshair N3 (390, 248) -->
    <line class="ct-topo-ray ct-ray-4" pathLength="1" x1="476" y1="54" x2="390" y2="248" stroke="url(#ct-ray-cobalt)" stroke-width="0.95"/>
    <!-- Ray 5: Primary Node N1 (304,180) -> Survey Crosshair N3 (390,248) -->
    <line class="ct-topo-ray ct-ray-5" pathLength="1" x1="304" y1="180" x2="390" y2="248" stroke="#93C5FD" stroke-opacity="0.76" stroke-width="0.85" stroke-dasharray="3 3"/>
    <!-- Ray 6: Primary Node N1 (304,180) & N3 (390,248) -> Distal Node N4 (308, 286) -->
    <polyline class="ct-topo-ray ct-ray-6" pathLength="1" points="304,180 308,286 390,248" stroke="#2563EB" stroke-opacity="0.28" stroke-width="0.8"/>

    <!-- Node N0: Astrolabe Pole Core (476, 54) -->
    <g transform="translate(476, 54)">
      <g class="ct-node-ignite ct-nd-0">
        <g class="ct-core-breathe">
          <circle cx="0" cy="0" r="26" fill="url(#ct-node-halo)"/>
          <circle cx="0" cy="0" r="11.5" stroke="#93C5FD" stroke-width="0.9"/>
        </g>
        <path d="M -17 0 H -7 M 7 0 H 17 M 0 -17 V -7 M 0 7 V 17" stroke="#2563EB" stroke-opacity="0.65" stroke-width="0.9" stroke-linecap="round"/>
        <circle cx="0" cy="0" r="5.6" fill="#F8FAFC" stroke="#2563EB" stroke-width="1.45"/>
        <circle cx="0" cy="0" r="2.2" fill="#2563EB"/>
      </g>
    </g>

    <!-- Node N5: Inner Orbit Zenith Diamond (353, 89 — on r=128 ring) -->
    <g transform="translate(353, 89)">
      <g class="ct-node-ignite ct-nd-5">
        <g class="ct-node-breathe-b"><use href="#ct-def-node-cross"/></g>
      </g>
    </g>

    <!-- Node N1: Primary Orbital Anchor (304, 180 — intersection of r=212 ring & ecliptic) -->
    <g transform="translate(304, 180)">
      <g class="ct-node-ignite ct-nd-1">
        <g class="ct-node-breathe-a"><use href="#ct-def-node-ring"/></g>
      </g>
    </g>
    <g class="ct-label-tag ct-lb-1">
      <line x1="292" y1="191" x2="274" y2="205" stroke="#93C5FD" stroke-width="0.75"/>
      <text x="270" y="208" text-anchor="end" fill="#2563EB" fill-opacity="0.72" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.4">NODE · 01</text>
    </g>

    <!-- Node N3: Lower Meridian Survey Crosshair (390, 248 — on r=212 ring) -->
    <g transform="translate(390, 248)">
      <g class="ct-node-ignite ct-nd-3">
        <g class="ct-node-breathe-b"><use href="#ct-def-node-ring"/></g>
      </g>
    </g>
    <g class="ct-label-tag ct-lb-2">
      <text x="404" y="251" fill="#2563EB" fill-opacity="0.62" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.3">R-212</text>
    </g>

    <!-- Node N2: Outer Vernier Diamond Beacon (210, 160 — on r=286 ring) -->
    <g transform="translate(210, 160)">
      <g class="ct-node-ignite ct-nd-2">
        <g class="ct-node-breathe-a"><use href="#ct-def-node-diamond"/></g>
      </g>
    </g>

    <!-- Node N4: Distal Triangulation Beacon (308, 286 — on r=286 ring) -->
    <g transform="translate(308, 286)">
      <g class="ct-node-ignite ct-nd-4">
        <g class="ct-node-breathe-b"><use href="#ct-def-node-diamond"/></g>
      </g>
    </g>
    <g class="ct-label-tag ct-lb-3">
      <text x="308" y="305" text-anchor="middle" fill="#93C5FD" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="7.2" letter-spacing="1.4">SYNC · OK</text>
    </g>
  </g>
</svg>`;
