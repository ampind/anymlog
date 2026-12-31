/**
 * Built-in porch entrance artwork for `blush-camellia` (绯樱素笺 · 宋人没骨山茶花枝).
 * Direct artistic counterpart to `LivingBranchArt.astro`:
 * 锥形笔锋抽枝 → 莫兰迪灰粉展叶 → 结蕾包萼 → 重瓣山茶逐层盛放 → 微风摇曳与落瓣常驻.
 * Pure SVG + CSS @keyframes, zero JS, zero CSS blur(), Safari/Chrome 100% identical.
 * Strict Morandi palette: #FDF9F9 / #8C3F50 / #8F6F76 / #B89BA2 / #D4788B / #FADCE3 / #FFFDFD.
 */

export const BLUSH_CAMELLIA_PORCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 490" fill="none" class="w-full h-full overflow-visible">
  <defs>
    <!-- Dried-rose bark gradients (#8C3F50 & #8F6F76 Morandi rosewood tones) -->
    <linearGradient id="bc-bark-main" x1="566" y1="24" x2="148" y2="192" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8C3F50" stop-opacity="0.88"/>
      <stop offset="48%" stop-color="#8C3F50" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#8F6F76" stop-opacity="0.68"/>
    </linearGradient>
    <linearGradient id="bc-bark-highlight" x1="560" y1="20" x2="220" y2="196" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FADCE3" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#B89BA2" stop-opacity="0.16"/>
    </linearGradient>
    <linearGradient id="bc-bark-twig" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#8C3F50" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#8F6F76" stop-opacity="0.64"/>
    </linearGradient>

    <!-- Morandi ash-rose & smoky taupe-pink leaf washes (#8F6F76 / #B89BA2 / #D4788B) -->
    <linearGradient id="bc-leaf-deep" x1="0" y1="0" x2="40" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8F6F76" stop-opacity="0.88"/>
      <stop offset="62%" stop-color="#8F6F76" stop-opacity="0.74"/>
      <stop offset="100%" stop-color="#B89BA2" stop-opacity="0.66"/>
    </linearGradient>
    <linearGradient id="bc-leaf-mist" x1="0" y1="0" x2="32" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8F6F76" stop-opacity="0.72"/>
      <stop offset="58%" stop-color="#B89BA2" stop-opacity="0.64"/>
      <stop offset="100%" stop-color="#FADCE3" stop-opacity="0.58"/>
    </linearGradient>
    <linearGradient id="bc-sprout-blush" x1="0" y1="0" x2="16" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8F6F76" stop-opacity="0.8"/>
      <stop offset="64%" stop-color="#B89BA2" stop-opacity="0.76"/>
      <stop offset="100%" stop-color="#D4788B" stop-opacity="0.78"/>
    </linearGradient>

    <!-- Song-dynasty boneless (没骨) multi-layer camellia petal washes: blush base -> pale sakura -> snow rim -->
    <linearGradient id="bc-petal-outer-grad" x1="0" y1="-1" x2="0" y2="-24" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#D4788B" stop-opacity="0.78"/>
      <stop offset="38%" stop-color="#FADCE3" stop-opacity="0.93"/>
      <stop offset="82%" stop-color="#FFFDFD" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="#FFFDFD" stop-opacity="0.96"/>
    </linearGradient>
    <linearGradient id="bc-petal-mid-grad" x1="0" y1="-1" x2="0" y2="-19" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#D4788B" stop-opacity="0.88"/>
      <stop offset="46%" stop-color="#FADCE3" stop-opacity="0.95"/>
      <stop offset="88%" stop-color="#FFFDFD" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="#FFFDFD" stop-opacity="0.97"/>
    </linearGradient>
    <linearGradient id="bc-petal-inner-grad" x1="0" y1="-1" x2="0" y2="-13.5" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8C3F50" stop-opacity="0.46"/>
      <stop offset="32%" stop-color="#D4788B" stop-opacity="0.86"/>
      <stop offset="76%" stop-color="#FADCE3" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#FFFDFD" stop-opacity="0.98"/>
    </linearGradient>
    <linearGradient id="bc-bud-grad" x1="0" y1="0" x2="0" y2="-15" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8C3F50" stop-opacity="0.74"/>
      <stop offset="42%" stop-color="#D4788B" stop-opacity="0.9"/>
      <stop offset="82%" stop-color="#FADCE3" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#FFFDFD" stop-opacity="0.98"/>
    </linearGradient>
    <radialGradient id="bc-heart-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#8C3F50" stop-opacity="0.28"/>
      <stop offset="56%" stop-color="#D4788B" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#FDF9F9" stop-opacity="0"/>
    </radialGradient>

    <!-- ==================== REUSABLE BOTANICAL CAMELLIA ORGANS (ORIGIN 0,0 AT NODE / HEART) ==================== -->
    <!-- 1. Primary ovate-elliptic camellia leaf with delicate venation -->
    <g id="bc-def-leaf-lg">
      <path d="M 0 0 Q 3.4 -0.5, 6.2 -0.2" stroke="#8C3F50" stroke-opacity="0.72" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M 5.8 -0.2 C 10.6 -8.1, 22.2 -9.4, 31.8 -3.8 C 35.4 -1.7, 38.2 -0.2, 40.8 0.8 C 37.4 2.2, 34 3.9, 29.8 5.6 C 20.4 9.3, 10.2 6.8, 5.8 -0.2 Z" fill="url(#bc-leaf-deep)" stroke="#8C3F50" stroke-opacity="0.3" stroke-width="0.58"/>
      <path d="M 6.2 -0.2 Q 22.4 -0.3, 38.4 0.7" stroke="#FDF9F9" stroke-opacity="0.54" stroke-width="0.66" stroke-linecap="round"/>
      <path d="M 12.4 -0.2 Q 15.8 -3.8, 19.8 -5 M 18.8 -0.2 Q 22.6 -3.8, 26.8 -4.5 M 25.2 0 Q 28.4 -2.5, 31.8 -2.8 M 14 0.1 Q 17.4 3.4, 21.6 4.6 M 20.6 0.2 Q 24.2 3.3, 28.2 4" stroke="#FDF9F9" stroke-opacity="0.34" stroke-width="0.46" stroke-linecap="round"/>
    </g>

    <!-- 2. Translucent Morandi companion leaf -->
    <g id="bc-def-leaf-sm">
      <path d="M 0 0 Q 2.5 -0.3, 4.6 0" stroke="#8F6F76" stroke-opacity="0.68" stroke-width="0.95" stroke-linecap="round"/>
      <path d="M 4.3 0 C 8.4 -5.6, 17.2 -6.4, 24.6 -2.5 C 27.4 -1, 29.5 -0.1, 31.4 0.5 C 28.8 1.5, 26.2 2.7, 23.2 3.9 C 15.8 6.6, 8 4.9, 4.3 0 Z" fill="url(#bc-leaf-mist)" stroke="#8C3F50" stroke-opacity="0.24" stroke-width="0.5"/>
      <path d="M 4.6 0 Q 17.2 -0.2, 29.4 0.4" stroke="#FDF9F9" stroke-opacity="0.48" stroke-width="0.54" stroke-linecap="round"/>
      <path d="M 10.6 -0.1 Q 13.4 -2.7, 16.6 -3.4 M 16.6 0 Q 19.6 -2.4, 22.6 -2.8 M 12 0.1 Q 14.8 2.5, 18.2 3.1" stroke="#FDF9F9" stroke-opacity="0.3" stroke-width="0.42" stroke-linecap="round"/>
    </g>

    <!-- 3. Side-curled young blush-edged leaf -->
    <g id="bc-def-leaf-curled">
      <path d="M 0 0 Q 2.2 -0.5, 4.2 -0.8" stroke="#8F6F76" stroke-opacity="0.7" stroke-width="0.88" stroke-linecap="round"/>
      <path d="M 3.9 -0.8 C 9 -5.6, 17.6 -6.8, 25.4 -3.5 C 21.4 -0.8, 16.6 1.3, 11.2 1.7 C 7.5 1.9, 5 0.9, 3.9 -0.8 Z" fill="url(#bc-leaf-deep)" stroke="#8C3F50" stroke-opacity="0.28" stroke-width="0.48"/>
      <path d="M 4.2 -0.7 Q 14.6 -2.8, 24.2 -3.2" stroke="#FADCE3" stroke-opacity="0.55" stroke-width="0.52" stroke-linecap="round"/>
    </g>

    <!-- 4. Blush-tipped young leaf bud -->
    <g id="bc-def-sprout">
      <path d="M 0 0 C 3.6 -3.6, 9.8 -4.1, 15.2 -0.7 C 10.4 2.4, 4 2.3, 0 0 Z" fill="url(#bc-sprout-blush)"/>
      <path d="M 0.9 -0.2 C 3.8 -4.4, 8.2 -5.6, 12.4 -3.8 C 9 -1.2, 4.6 -0.2, 0.9 -0.2 Z" fill="#FADCE3" fill-opacity="0.62"/>
    </g>

    <!-- 5. Three concentric tiers of boneless camellia petals (outer guard, middle imbricated, inner cupped) -->
    <g id="bc-def-petal-outer">
      <path d="M 0 -1.4 C -8.6 -5.2, -12.8 -15.8, -5.8 -21.8 C -2.8 -24.4, -0.7 -23.4, 0 -22.3 C 0.7 -23.4, 2.8 -24.4, 5.8 -21.8 C 12.8 -15.8, 8.6 -5.2, 0 -1.4 Z" fill="url(#bc-petal-outer-grad)" stroke="#8C3F50" stroke-opacity="0.26" stroke-width="0.6"/>
      <path d="M 0 -3.2 L 0 -18.6 M -0.8 -4.2 Q -4.2 -11.4, -4.6 -17.2 M 0.8 -4.2 Q 4.2 -11.4, 4.6 -17.2" stroke="#D4788B" stroke-opacity="0.24" stroke-width="0.45" stroke-linecap="round"/>
    </g>

    <g id="bc-def-petal-mid">
      <path d="M 0 -1.2 C -6.8 -4.4, -9.8 -12.8, -4.4 -17.6 C -2 -19.6, -0.5 -18.8, 0 -18 C 0.5 -18.8, 2 -19.6, 4.4 -17.6 C 9.8 -12.8, 6.8 -4.4, 0 -1.2 Z" fill="url(#bc-petal-mid-grad)" stroke="#8C3F50" stroke-opacity="0.28" stroke-width="0.56"/>
      <path d="M 0 -2.6 L 0 -14.8 M -0.7 -3.6 Q -3.2 -9.4, -3.4 -13.6 M 0.7 -3.6 Q 3.2 -9.4, 3.4 -13.6" stroke="#D4788B" stroke-opacity="0.22" stroke-width="0.42" stroke-linecap="round"/>
    </g>

    <g id="bc-def-petal-inner">
      <path d="M 0 -0.8 C -4.8 -3.2, -6.6 -9.4, -2.8 -12.8 C -0.9 -14.4, 0.9 -14.4, 2.8 -12.8 C 6.6 -9.4, 4.8 -3.2, 0 -0.8 Z" fill="url(#bc-petal-inner-grad)" stroke="#8C3F50" stroke-opacity="0.3" stroke-width="0.5"/>
    </g>

    <!-- 6. Delicate Morandi rose-ivory camellia stamen crown -->
    <g id="bc-def-stamens">
      <circle cx="0" cy="0" r="10.5" fill="url(#bc-heart-glow)"/>
      <g stroke="#8C3F50" stroke-opacity="0.62" stroke-width="0.54" stroke-linecap="round">
        <path d="M 0 0 Q -1 -3.8, -0.3 -7.4"/>
        <path d="M 0 0 Q 1.9 -3.6, 4 -6.4"/>
        <path d="M 0 0 Q 3.8 -2.2, 6.6 -3.4"/>
        <path d="M 0 0 Q 4 0.8, 7.2 0.6"/>
        <path d="M 0 0 Q 3.4 2.8, 5.8 4.6"/>
        <path d="M 0 0 Q 1.2 3.8, 2.8 6.8"/>
        <path d="M 0 0 Q -1.2 4, -1.6 7"/>
        <path d="M 0 0 Q -3.2 3, -5.4 5.2"/>
        <path d="M 0 0 Q -4 0.9, -7.2 1.2"/>
        <path d="M 0 0 Q -3.6 -2.4, -6.2 -4"/>
        <path d="M 0 0 Q -2 -3.6, -3.6 -6.6"/>
      </g>
      <g fill="#FFFDFD" stroke="#D4788B" stroke-width="0.45">
        <circle cx="-0.3" cy="-7.6" r="1.05"/>
        <circle cx="4.2" cy="-6.6" r="0.98"/>
        <circle cx="6.8" cy="-3.5" r="1"/>
        <circle cx="7.4" cy="0.6" r="0.98"/>
        <circle cx="6" cy="4.8" r="1.05"/>
        <circle cx="2.9" cy="7" r="0.98"/>
        <circle cx="-1.7" cy="7.2" r="1"/>
        <circle cx="-5.6" cy="5.4" r="0.98"/>
        <circle cx="-7.4" cy="1.2" r="1.05"/>
        <circle cx="-6.4" cy="-4.2" r="0.98"/>
        <circle cx="-3.7" cy="-6.8" r="1"/>
      </g>
      <circle cx="0" cy="0" r="2.2" fill="#8C3F50" fill-opacity="0.48"/>
      <circle cx="0" cy="0" r="1.1" fill="#FADCE3"/>
    </g>

    <!-- 7. Plump sepal-clasped camellia flower bud -->
    <g id="bc-def-bud-stalked">
      <path d="M 0 0 Q 0.7 -3.8, 0 -7.4" stroke="#8C3F50" stroke-opacity="0.78" stroke-width="1.1" stroke-linecap="round"/>
      <g transform="translate(0, -7.2)">
        <path d="M 0 -0.8 C -5.4 -3.8, -6 -11, 0 -14.8 C 6 -11, 5.4 -3.8, 0 -0.8 Z" fill="url(#bc-bud-grad)" stroke="#8C3F50" stroke-opacity="0.38" stroke-width="0.56"/>
        <path d="M -1.6 -2.6 Q -2.2 -8.2, 0.4 -12.6" stroke="#FFFDFD" stroke-opacity="0.64" stroke-width="0.68" stroke-linecap="round"/>
        <!-- Overlapping rounded camellia calyx sepals -->
        <path d="M -4.2 -1.2 C -3.8 -5.2, -0.8 -5.8, 0 -1.6 C 0.8 -5.8, 3.8 -5.2, 4.2 -1.2 C 1.8 0.4, -1.8 0.4, -4.2 -1.2 Z" fill="#8F6F76" fill-opacity="0.88" stroke="#8C3F50" stroke-opacity="0.45" stroke-width="0.5"/>
      </g>
    </g>

    <!-- ==================== TAPERED CALLIGRAPHY BRUSH GROWTH MASKS (ZERO 0ms CAP LEAK) ==================== -->
    <mask id="bc-mask-bough" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-main-tip" pathLength="1" d="M 572 30 C 538 40, 508 48, 482 62 C 454 78, 434 104, 410 126 C 382 148, 350 152, 318 164 C 286 176, 262 198, 234 204 C 204 210, 176 200, 150 188" stroke="white" stroke-width="4.2" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-main-mid" pathLength="1" d="M 572 30 C 538 40, 508 48, 482 62 C 454 78, 434 104, 410 126 C 382 148, 350 152, 318 164 C 286 176, 262 198, 234 204 C 204 210, 176 200, 150 188" stroke="white" stroke-width="10" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-main-full" pathLength="1" d="M 572 30 C 538 40, 508 48, 482 62 C 454 78, 434 104, 410 126 C 382 148, 350 152, 318 164 C 286 176, 262 198, 234 204 C 204 210, 176 200, 150 188" stroke="white" stroke-width="24" stroke-linecap="round"/>
    </mask>

    <mask id="bc-mask-twig-1" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-t1-tip" pathLength="1" d="M 482 62 C 458 48, 436 40, 412 40 C 382 40, 362 48, 336 46 C 310 44, 290 40, 270 36" stroke="white" stroke-width="2.8" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-t1-full" pathLength="1" d="M 482 62 C 458 48, 436 40, 412 40 C 382 40, 362 48, 336 46 C 310 44, 290 40, 270 36" stroke="white" stroke-width="9" stroke-linecap="round"/>
    </mask>

    <mask id="bc-mask-twig-2" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-t2-tip" pathLength="1" d="M 410 126 C 426 150, 436 172, 436 196 C 436 224, 436 246, 432 270 C 426 298, 418 320, 406 340 C 396 356, 386 368, 376 380" stroke="white" stroke-width="3" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-t2-full" pathLength="1" d="M 410 126 C 426 150, 436 172, 436 196 C 436 224, 436 246, 432 270 C 426 298, 418 320, 406 340 C 396 356, 386 368, 376 380" stroke="white" stroke-width="10" stroke-linecap="round"/>
    </mask>

    <mask id="bc-mask-twig-2a" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-t2a-tip" pathLength="1" d="M 432 270 C 448 278, 462 284, 474 294 C 488 306, 498 316, 506 328" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-t2a-full" pathLength="1" d="M 432 270 C 448 278, 462 284, 474 294 C 488 306, 498 316, 506 328" stroke="white" stroke-width="7" stroke-linecap="round"/>
    </mask>

    <mask id="bc-mask-twig-3" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-t3-tip" pathLength="1" d="M 318 164 C 302 148, 288 136, 272 128 C 254 119, 236 116, 218 114" stroke="white" stroke-width="2.4" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-t3-full" pathLength="1" d="M 318 164 C 302 148, 288 136, 272 128 C 254 119, 236 116, 218 114" stroke="white" stroke-width="8" stroke-linecap="round"/>
    </mask>

    <mask id="bc-mask-twig-4" maskUnits="userSpaceOnUse">
      <path class="bc-mask-stroke bc-m-t4-tip" pathLength="1" d="M 234 204 C 222 216, 212 226, 202 234 C 190 243, 180 247, 170 250" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
      <path class="bc-mask-stroke bc-m-t4-full" pathLength="1" d="M 234 204 C 222 216, 212 226, 202 234 C 190 243, 180 247, 170 250" stroke="white" stroke-width="7" stroke-linecap="round"/>
    </mask>
  </defs>

  <style>
    /* Stage 1: Tapered brush-stroke branch drawing (80ms - 2360ms) */
    .bc-mask-stroke {
      opacity: 0;
      stroke-dasharray: 1.1 3;
      stroke-dashoffset: 1.1;
      animation: bcMaskDraw 1680ms cubic-bezier(0.25, 0.9, 0.32, 1) forwards;
    }
    .bc-m-main-tip { animation-delay: 80ms; animation-duration: 1720ms; }
    .bc-m-main-mid { animation-delay: 130ms; animation-duration: 1720ms; }
    .bc-m-main-full { animation-delay: 185ms; animation-duration: 1720ms; }

    .bc-m-t1-tip { animation-delay: 520ms; animation-duration: 1120ms; }
    .bc-m-t1-full { animation-delay: 575ms; animation-duration: 1120ms; }

    .bc-m-t2-tip { animation-delay: 800ms; animation-duration: 1340ms; }
    .bc-m-t2-full { animation-delay: 855ms; animation-duration: 1340ms; }

    .bc-m-t2a-tip { animation-delay: 1460ms; animation-duration: 820ms; }
    .bc-m-t2a-full { animation-delay: 1510ms; animation-duration: 820ms; }

    .bc-m-t3-tip { animation-delay: 1160ms; animation-duration: 920ms; }
    .bc-m-t3-full { animation-delay: 1210ms; animation-duration: 920ms; }

    .bc-m-t4-tip { animation-delay: 1580ms; animation-duration: 760ms; }
    .bc-m-t4-full { animation-delay: 1630ms; animation-duration: 760ms; }

    /* Stage 2: Morandi ash-rose leaves & blush sprouts unfurling (1220ms - 2520ms) */
    .bc-leaf-grow {
      opacity: 0;
      transform-origin: 0 0;
      animation: bcOrganUnfurl 1080ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bc-lg-1 { animation-delay: 1220ms; } .bc-lg-2 { animation-delay: 1340ms; }
    .bc-lg-3 { animation-delay: 1460ms; } .bc-lg-4 { animation-delay: 1580ms; }
    .bc-lg-5 { animation-delay: 1700ms; } .bc-lg-6 { animation-delay: 1820ms; }
    .bc-lg-7 { animation-delay: 1940ms; } .bc-lg-8 { animation-delay: 2060ms; }
    .bc-lg-9 { animation-delay: 2180ms; } .bc-lg-10 { animation-delay: 2300ms; }

    /* Stage 3: Plump sepal-clasped buds & multi-ring camellia petal layering (2280ms - 4250ms) */
    .bc-bud-grow {
      opacity: 0;
      transform-origin: 0 0;
      animation: bcOrganUnfurl 940ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bc-bd-1 { animation-delay: 2280ms; } .bc-bd-2 { animation-delay: 2540ms; } .bc-bd-3 { animation-delay: 2780ms; }

    .bc-stalk-appear {
      opacity: 0;
      transform-origin: 0 0;
      animation: bcStalkIn 380ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bc-sk-hero { animation-delay: 2420ms; } .bc-sk-top { animation-delay: 2820ms; }
    .bc-sk-drop { animation-delay: 3060ms; } .bc-sk-side { animation-delay: 3340ms; }

    .bc-petal-open {
      opacity: 0;
      transform-origin: 0 0;
      animation: bcPetalBloom 960ms cubic-bezier(0.2, 0.95, 0.3, 1) forwards;
    }
    /* Hero Camellia #1 rings (outer -> mid -> inner) */
    .bc-p-h1 { animation-delay: 2480ms; } .bc-p-h2 { animation-delay: 2550ms; } .bc-p-h3 { animation-delay: 2620ms; }
    .bc-p-h4 { animation-delay: 2690ms; } .bc-p-h5 { animation-delay: 2760ms; } .bc-p-h6 { animation-delay: 2830ms; }
    .bc-p-hm1 { animation-delay: 2910ms; } .bc-p-hm2 { animation-delay: 2975ms; } .bc-p-hm3 { animation-delay: 3040ms; }
    .bc-p-hm4 { animation-delay: 3105ms; } .bc-p-hm5 { animation-delay: 3170ms; } .bc-p-hm6 { animation-delay: 3235ms; }
    .bc-p-hi1 { animation-delay: 3310ms; } .bc-p-hi2 { animation-delay: 3370ms; } .bc-p-hi3 { animation-delay: 3430ms; }
    .bc-p-hi4 { animation-delay: 3490ms; } .bc-p-hi5 { animation-delay: 3550ms; }

    /* Upper Camellia #2 rings */
    .bc-p-t1 { animation-delay: 2880ms; } .bc-p-t2 { animation-delay: 2950ms; } .bc-p-t3 { animation-delay: 3020ms; }
    .bc-p-t4 { animation-delay: 3090ms; } .bc-p-t5 { animation-delay: 3160ms; }
    .bc-p-tm1 { animation-delay: 3240ms; } .bc-p-tm2 { animation-delay: 3310ms; } .bc-p-tm3 { animation-delay: 3380ms; }
    .bc-p-tm4 { animation-delay: 3450ms; } .bc-p-tm5 { animation-delay: 3520ms; }

    /* Draping Right Camellia #3 rings */
    .bc-p-d1 { animation-delay: 3120ms; } .bc-p-d2 { animation-delay: 3190ms; } .bc-p-d3 { animation-delay: 3260ms; }
    .bc-p-d4 { animation-delay: 3330ms; } .bc-p-d5 { animation-delay: 3400ms; }
    .bc-p-dm1 { animation-delay: 3480ms; } .bc-p-dm2 { animation-delay: 3550ms; } .bc-p-dm3 { animation-delay: 3620ms; }
    .bc-p-dm4 { animation-delay: 3690ms; } .bc-p-dm5 { animation-delay: 3760ms; }
    .bc-p-di1 { animation-delay: 3830ms; } .bc-p-di2 { animation-delay: 3890ms; } .bc-p-di3 { animation-delay: 3950ms; }

    /* Side Profile Camellia #4 */
    .bc-p-s1 { animation-delay: 3400ms; } .bc-p-s2 { animation-delay: 3480ms; } .bc-p-s3 { animation-delay: 3560ms; }
    .bc-p-s4 { animation-delay: 3640ms; } .bc-p-s5 { animation-delay: 3720ms; }

    .bc-stamen-bloom {
      opacity: 0;
      transform-origin: 0 0;
      animation: bcStamenOpen 820ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .bc-st-hero { animation-delay: 3620ms; } .bc-st-top { animation-delay: 3580ms; }
    .bc-st-drop { animation-delay: 3980ms; } .bc-st-side { animation-delay: 3780ms; }

    /* Stage 4: Ambient gentle breeze & drifting translucent sakura-camellia petals */
    .bc-canopy-breeze {
      transform-origin: 565px 30px;
      animation: bcMainBreeze 15.2s ease-in-out infinite;
    }
    .bc-sub-breeze-a {
      transform-origin: 0 0;
      animation: bcSubSwayA 11.6s ease-in-out infinite;
    }
    .bc-sub-breeze-b {
      transform-origin: 0 0;
      animation: bcSubSwayB 13.8s ease-in-out -3.4s infinite;
    }
    .bc-drift-petal-1 {
      opacity: 0;
      animation: bcPetalDriftA 13.2s cubic-bezier(0.32, 0.08, 0.42, 0.96) 4400ms infinite;
    }
    .bc-drift-petal-2 {
      opacity: 0;
      animation: bcPetalDriftB 15.8s cubic-bezier(0.32, 0.08, 0.42, 0.96) 7600ms infinite;
    }

    @keyframes bcMaskDraw {
      0% { opacity: 0; stroke-dashoffset: 1.1; }
      2% { opacity: 1; stroke-dashoffset: 1.07; }
      100% { opacity: 1; stroke-dashoffset: 0; }
    }
    @keyframes bcOrganUnfurl {
      0% { opacity: 0; transform: scale(0.06) rotate(-14deg); }
      74% { opacity: 0.95; transform: scale(1.04) rotate(2deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes bcStalkIn {
      0% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes bcPetalBloom {
      0% { opacity: 0; transform: scale(0.14) translateY(1px); }
      76% { opacity: 0.97; transform: scale(1.05) translateY(0px); }
      100% { opacity: 1; transform: scale(1) translateY(0px); }
    }
    @keyframes bcStamenOpen {
      0% { opacity: 0; transform: scale(0.2) rotate(-12deg); }
      100% { opacity: 1; transform: scale(1) rotate(0deg); }
    }
    @keyframes bcMainBreeze {
      0%, 100% { transform: rotate(0deg); }
      45% { transform: rotate(-0.72deg); }
      78% { transform: rotate(0.38deg); }
    }
    @keyframes bcSubSwayA {
      0%, 100% { transform: rotate(0deg); }
      50% { transform: rotate(0.95deg); }
    }
    @keyframes bcSubSwayB {
      0%, 100% { transform: rotate(0deg); }
      48% { transform: rotate(-1.05deg); }
    }
    @keyframes bcPetalDriftA {
      0% { opacity: 0; transform: translate(0px, 0px) rotate(0deg) scale(0.86); }
      12% { opacity: 0.86; transform: translate(-18px, 22px) rotate(26deg) scale(0.96); }
      34% { opacity: 0.72; transform: translate(-48px, 56px) rotate(-16deg) scale(0.92); }
      54%, 100% { opacity: 0; transform: translate(-82px, 96px) rotate(40deg) scale(0.8); }
    }
    @keyframes bcPetalDriftB {
      0% { opacity: 0; transform: translate(0px, 0px) rotate(8deg) scale(0.82); }
      14% { opacity: 0.82; transform: translate(-22px, 26px) rotate(-22deg) scale(0.94); }
      38% { opacity: 0.66; transform: translate(-54px, 64px) rotate(24deg) scale(0.9); }
      58%, 100% { opacity: 0; transform: translate(-88px, 108px) rotate(-32deg) scale(0.78); }
    }

    @media (prefers-reduced-motion: reduce) {
      .bc-mask-stroke {
        animation: none !important;
        opacity: 1 !important;
        stroke-dasharray: none !important;
        stroke-dashoffset: 0 !important;
      }
      .bc-leaf-grow, .bc-bud-grow, .bc-stalk-appear, .bc-petal-open, .bc-stamen-bloom {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
      .bc-canopy-breeze, .bc-sub-breeze-a, .bc-sub-breeze-b {
        animation: none !important;
        transform: none !important;
      }
      .bc-drift-petal-1, .bc-drift-petal-2 {
        animation: none !important;
        opacity: 0 !important;
      }
    }
  </style>

  <!-- Whole camellia bough canopy with gentle 15.2s breeze anchored at top-right entry (565, 30) -->
  <g class="bc-canopy-breeze">
    <!-- ==================== 1. MAIN ROSEWOOD CAMELLIA BOUGH ==================== -->
    <g mask="url(#bc-mask-bough)">
      <path d="M 575 20 C 540 30, 509 40, 480 55 C 474 58, 471 60, 466 65 C 444 82, 428 102, 407 120 C 401 125, 396 128, 388 132 C 365 144, 341 149, 316 159.5 C 285 172, 261 193, 233.5 200.8 C 204 207, 177 198, 150.2 187.2 C 149.3 187, 149.1 188.2, 149.9 188.7 C 176 200.6, 204 211.2, 235 206.6 C 264 200.5, 288 179.5, 320 168.2 C 346 158.2, 371 153.2, 396 140.2 C 405 135.5, 411 132.5, 416 127.5 C 438 107, 456 87, 485 69.5 C 513 54, 543 46, 575 39 Z" fill="url(#bc-bark-main)"/>
      <path d="M 570 25.5 C 538 35, 508 45, 481 59.5 C 452 77, 433 101, 409 123.2 C 382 145, 350 150, 318 162.2 C 287 174, 262 195.5, 234 202.6" stroke="url(#bc-bark-highlight)" stroke-width="2.2" stroke-linecap="round"/>
    </g>

    <!-- ==================== 2. UPPER FLORAL TWIG 1 (482,62 -> 270,36) ==================== -->
    <g transform="translate(482, 62)">
      <g class="bc-sub-breeze-a">
        <g transform="translate(-482, -62)">
          <g mask="url(#bc-mask-twig-1)">
            <path d="M 483.5 59.2 C 459 45.4, 436.5 37.6, 412 37.8 C 382 38, 362 46.2, 336 44.4 C 310 42.6, 290 38.8, 270.2 35.3 C 269.4 35.2, 269.2 36.2, 270 36.6 C 290 40.8, 310 45.4, 336 47.6 C 362 49.8, 382 42.2, 412 42.4 C 436 42.6, 457.5 50.8, 480.8 64.6 Z" fill="url(#bc-bark-twig)"/>
          </g>

          <!-- Leaves & sprout on Upper Twig 1 -->
          <g transform="translate(412, 40) rotate(-142)"><g class="bc-leaf-grow bc-lg-2"><use href="#bc-def-leaf-lg"/></g></g>
          <g transform="translate(408, 41) rotate(146)"><g class="bc-leaf-grow bc-lg-3"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(350, 46) rotate(142)"><g class="bc-leaf-grow bc-lg-5"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(302, 42) rotate(-148)"><g class="bc-leaf-grow bc-lg-6"><use href="#bc-def-leaf-curled"/></g></g>
          <g transform="translate(270, 36) rotate(-168)"><g class="bc-leaf-grow bc-lg-8"><use href="#bc-def-sprout"/></g></g>

          <!-- Plump Camellia Bud #1 (292, 40) -->
          <g transform="translate(292, 40) rotate(-26)">
            <g class="bc-bud-grow bc-bd-1"><use href="#bc-def-bud-stalked"/></g>
          </g>

          <!-- Upper Double-Ring Camellia #2 (336, 46) -->
          <g transform="translate(336, 46)">
            <g class="bc-stalk-appear bc-sk-top">
              <path d="M 0 0 Q -1.2 -3.2, -2 -5.8" stroke="#8C3F50" stroke-width="1.15" stroke-linecap="round"/>
            </g>
            <g transform="translate(-2, -5.8) rotate(-8) scale(0.84)">
              <g transform="rotate(0)"><g class="bc-petal-open bc-p-t1"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(72)"><g class="bc-petal-open bc-p-t2"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(144)"><g class="bc-petal-open bc-p-t3"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(216)"><g class="bc-petal-open bc-p-t4"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(288)"><g class="bc-petal-open bc-p-t5"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(36)"><g class="bc-petal-open bc-p-tm1"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(108)"><g class="bc-petal-open bc-p-tm2"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(180)"><g class="bc-petal-open bc-p-tm3"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(252)"><g class="bc-petal-open bc-p-tm4"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(324)"><g class="bc-petal-open bc-p-tm5"><use href="#bc-def-petal-mid"/></g></g>
              <g class="bc-stamen-bloom bc-st-top"><use href="#bc-def-stamens"/></g>
            </g>
          </g>
        </g>
      </g>
    </g>

    <!-- ==================== 3. DRAPING RIGHT CAMELLIA TWIG 2 + SUB-TWIG 2A ==================== -->
    <g transform="translate(410, 126)">
      <g class="bc-sub-breeze-b">
        <g transform="translate(-410, -126)">
          <g mask="url(#bc-mask-twig-2)">
            <path d="M 413.4 124.8 C 429.2 149, 439 171.5, 438.8 196 C 438.6 224, 438.4 246.2, 434.2 270.4 C 428 298.5, 419.8 320.6, 407.6 340.8 C 397.4 357.8, 387.4 369.8, 376.6 380.5 C 375.9 381.1, 375 380.3, 375.5 379.5 C 386.4 368.4, 395.2 356.5, 404.8 339.4 C 416.4 319.4, 424.2 297.5, 429.8 269.6 C 433.6 245.8, 433.4 223.8, 433.2 196 C 433 172.5, 422.8 151, 407.2 127.4 Z" fill="url(#bc-bark-twig)"/>
          </g>
          <g mask="url(#bc-mask-twig-2a)">
            <path d="M 433.2 268.6 C 449.2 276.6, 463.2 282.8, 475.2 293 C 489.2 305, 499 315.2, 506.6 327.5 C 507 328.3, 506 328.9, 505.4 328.2 C 497.4 316.4, 487.2 306.6, 473 295 C 461 285, 447.2 279.2, 431 271.4 Z" fill="url(#bc-bark-twig)"/>
          </g>

          <!-- Leaves along Draping Twig 2 -->
          <g transform="translate(436, 194) rotate(24)"><g class="bc-leaf-grow bc-lg-4"><use href="#bc-def-leaf-lg"/></g></g>
          <g transform="translate(435, 190) rotate(-146)"><g class="bc-leaf-grow bc-lg-5"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(431, 266) rotate(-146)"><g class="bc-leaf-grow bc-lg-7"><use href="#bc-def-leaf-lg"/></g></g>
          <g transform="translate(474, 294) rotate(18)"><g class="bc-leaf-grow bc-lg-8"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(406, 338) rotate(148)"><g class="bc-leaf-grow bc-lg-9"><use href="#bc-def-leaf-lg"/></g></g>
          <g transform="translate(408, 335) rotate(22)"><g class="bc-leaf-grow bc-lg-10"><use href="#bc-def-leaf-curled"/></g></g>
          <g transform="translate(506, 328) rotate(54)"><g class="bc-leaf-grow bc-lg-10"><use href="#bc-def-sprout"/></g></g>
          <g transform="translate(376, 380) rotate(132)"><g class="bc-leaf-grow bc-lg-10"><use href="#bc-def-sprout"/></g></g>

          <!-- Plump Side Camellia Bud #2 (488, 306) -->
          <g transform="translate(488, 306) rotate(118)">
            <g class="bc-bud-grow bc-bd-2"><use href="#bc-def-bud-stalked"/></g>
          </g>

          <!-- Draping Triple-Ring Camellia #3 (434, 252) -->
          <g transform="translate(434, 252)">
            <g class="bc-stalk-appear bc-sk-drop">
              <path d="M 0 0 Q 3.8 1.6, 6.6 3.2" stroke="#8C3F50" stroke-width="1.2" stroke-linecap="round"/>
            </g>
            <g transform="translate(6.6, 3.2) rotate(16) scale(1.06)">
              <g transform="rotate(0)"><g class="bc-petal-open bc-p-d1"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(72)"><g class="bc-petal-open bc-p-d2"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(144)"><g class="bc-petal-open bc-p-d3"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(216)"><g class="bc-petal-open bc-p-d4"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(288)"><g class="bc-petal-open bc-p-d5"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(36)"><g class="bc-petal-open bc-p-dm1"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(108)"><g class="bc-petal-open bc-p-dm2"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(180)"><g class="bc-petal-open bc-p-dm3"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(252)"><g class="bc-petal-open bc-p-dm4"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(324)"><g class="bc-petal-open bc-p-dm5"><use href="#bc-def-petal-mid"/></g></g>
              <g transform="rotate(18)"><g class="bc-petal-open bc-p-di1"><use href="#bc-def-petal-inner"/></g></g>
              <g transform="rotate(138)"><g class="bc-petal-open bc-p-di2"><use href="#bc-def-petal-inner"/></g></g>
              <g transform="rotate(258)"><g class="bc-petal-open bc-p-di3"><use href="#bc-def-petal-inner"/></g></g>
              <g class="bc-stamen-bloom bc-st-drop"><use href="#bc-def-stamens"/></g>
            </g>
          </g>
        </g>
      </g>
    </g>

    <!-- ==================== 4. MID-LEFT FLORAL TWIG 3 & DISTAL TWIG 4 ==================== -->
    <g transform="translate(318, 164)">
      <g class="bc-sub-breeze-a">
        <g transform="translate(-318, -164)">
          <g mask="url(#bc-mask-twig-3)">
            <path d="M 319.4 162.2 C 303.2 146.2, 289 134.2, 272.8 126.4 C 254.6 117.4, 236.4 114.5, 218.2 113.2 C 217.4 113.1, 217.2 114.2, 218 114.6 C 235.8 117.2, 253.4 120.6, 271.2 129.8 C 287 138, 300.8 150, 316.6 165.8 Z" fill="url(#bc-bark-twig)"/>
          </g>

          <g transform="translate(274, 128) rotate(-132)"><g class="bc-leaf-grow bc-lg-6"><use href="#bc-def-leaf-lg"/></g></g>
          <g transform="translate(270, 127) rotate(164)"><g class="bc-leaf-grow bc-lg-7"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(218, 114) rotate(-172)"><g class="bc-leaf-grow bc-lg-9"><use href="#bc-def-sprout"/></g></g>

          <!-- Side-Profile Cupped Camellia #4 (250, 120) -->
          <g transform="translate(250, 120)">
            <g class="bc-stalk-appear bc-sk-side">
              <path d="M 0 0 Q -1.2 -3.4, -2.2 -6.2" stroke="#8C3F50" stroke-width="1.05" stroke-linecap="round"/>
            </g>
            <g transform="translate(-2.2, -6.2) rotate(-18) scale(0.82)">
              <g transform="rotate(-62)"><g class="bc-petal-open bc-p-s1"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(-22)"><g class="bc-petal-open bc-p-s2"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(20)"><g class="bc-petal-open bc-p-s3"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(60)"><g class="bc-petal-open bc-p-s4"><use href="#bc-def-petal-outer"/></g></g>
              <g transform="rotate(-4)"><g class="bc-petal-open bc-p-s5"><use href="#bc-def-petal-mid"/></g></g>
              <g class="bc-stamen-bloom bc-st-side">
                <use href="#bc-def-stamens" transform="scale(0.85)"/>
                <path d="M -5.2 -0.2 Q 0 4.2, 5.2 -0.2" fill="#8F6F76" stroke="#8C3F50" stroke-width="1.4" stroke-linecap="round"/>
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>

    <g transform="translate(234, 204)">
      <g class="bc-sub-breeze-b">
        <g transform="translate(-234, -204)">
          <g mask="url(#bc-mask-twig-4)">
            <path d="M 235.2 205.2 C 223.2 217.2, 213 227.2, 202.8 235.2 C 190.6 244.2, 180.4 248.2, 170.2 250.7 C 169.4 250.8, 169.2 249.8, 169.9 249.4 C 179.8 246.4, 189.6 242, 201.2 232.8 C 211.2 224.8, 221 214.8, 232.8 202.8 Z" fill="url(#bc-bark-twig)"/>
          </g>
          <g transform="translate(202, 234) rotate(136)"><g class="bc-leaf-grow bc-lg-8"><use href="#bc-def-leaf-sm"/></g></g>
          <g transform="translate(198, 236) rotate(168)"><g class="bc-leaf-grow bc-lg-9"><use href="#bc-def-leaf-curled"/></g></g>
          <g transform="translate(170, 250) rotate(164)"><g class="bc-leaf-grow bc-lg-10"><use href="#bc-def-sprout"/></g></g>
        </g>
      </g>
    </g>

    <!-- ==================== 5. MAIN BOUGH GUARD LEAVES, HERO DOUBLE CAMELLIA & DISTAL BUD ==================== -->
    <g transform="translate(494, 60) rotate(124)"><g class="bc-leaf-grow bc-lg-1"><use href="#bc-def-leaf-lg"/></g></g>
    <g transform="translate(488, 64) rotate(154)"><g class="bc-leaf-grow bc-lg-2"><use href="#bc-def-leaf-sm"/></g></g>

    <!-- Guard leaf cluster cradling Hero Camellia #1 -->
    <g transform="translate(390, 136) rotate(-142)"><g class="bc-leaf-grow bc-lg-3"><use href="#bc-def-leaf-lg"/></g></g>
    <g transform="translate(385, 139) rotate(-106)"><g class="bc-leaf-grow bc-lg-4"><use href="#bc-def-leaf-curled"/></g></g>
    <g transform="translate(352, 153) rotate(118)"><g class="bc-leaf-grow bc-lg-4"><use href="#bc-def-leaf-lg"/></g></g>
    <g transform="translate(348, 155) rotate(152)"><g class="bc-leaf-grow bc-lg-5"><use href="#bc-def-leaf-sm"/></g></g>

    <g transform="translate(270, 188) rotate(-138)"><g class="bc-leaf-grow bc-lg-7"><use href="#bc-def-leaf-lg"/></g></g>
    <g transform="translate(265, 191) rotate(-104)"><g class="bc-leaf-grow bc-lg-8"><use href="#bc-def-leaf-sm"/></g></g>
    <g transform="translate(182, 198) rotate(-146)"><g class="bc-leaf-grow bc-lg-9"><use href="#bc-def-leaf-sm"/></g></g>
    <g transform="translate(150, 188) rotate(-158)"><g class="bc-leaf-grow bc-lg-10"><use href="#bc-def-sprout"/></g></g>

    <!-- Plump Camellia Bud #3 beside Hero Blossom (344, 152) -->
    <g transform="translate(344, 152) rotate(-42)">
      <g class="bc-bud-grow bc-bd-3"><use href="#bc-def-bud-stalked"/></g>
    </g>

    <!-- HERO DOUBLE-LAYERED SONG BONELESS CAMELLIA #1 (372, 144 — 17 imbricated petals in 3 concentric tiers) -->
    <g transform="translate(372, 144)">
      <g class="bc-stalk-appear bc-sk-hero">
        <path d="M 0 0 Q -1.8 -3.4, -3 -6" stroke="#8C3F50" stroke-width="1.35" stroke-linecap="round"/>
      </g>
      <g transform="translate(-3, -6) rotate(8) scale(1.26)">
        <!-- Outer Tier: 6 lush broad guard petals -->
        <g transform="rotate(0)"><g class="bc-petal-open bc-p-h1"><use href="#bc-def-petal-outer"/></g></g>
        <g transform="rotate(60)"><g class="bc-petal-open bc-p-h2"><use href="#bc-def-petal-outer"/></g></g>
        <g transform="rotate(120)"><g class="bc-petal-open bc-p-h3"><use href="#bc-def-petal-outer"/></g></g>
        <g transform="rotate(180)"><g class="bc-petal-open bc-p-h4"><use href="#bc-def-petal-outer"/></g></g>
        <g transform="rotate(240)"><g class="bc-petal-open bc-p-h5"><use href="#bc-def-petal-outer"/></g></g>
        <g transform="rotate(300)"><g class="bc-petal-open bc-p-h6"><use href="#bc-def-petal-outer"/></g></g>

        <!-- Middle Tier: 6 imbricated cupped petals offset by 30° -->
        <g transform="rotate(30)"><g class="bc-petal-open bc-p-hm1"><use href="#bc-def-petal-mid"/></g></g>
        <g transform="rotate(90)"><g class="bc-petal-open bc-p-hm2"><use href="#bc-def-petal-mid"/></g></g>
        <g transform="rotate(150)"><g class="bc-petal-open bc-p-hm3"><use href="#bc-def-petal-mid"/></g></g>
        <g transform="rotate(210)"><g class="bc-petal-open bc-p-hm4"><use href="#bc-def-petal-mid"/></g></g>
        <g transform="rotate(270)"><g class="bc-petal-open bc-p-hm5"><use href="#bc-def-petal-mid"/></g></g>
        <g transform="rotate(330)"><g class="bc-petal-open bc-p-hm6"><use href="#bc-def-petal-mid"/></g></g>

        <!-- Inner Heart Tier: 5 incurved blush heart petals -->
        <g transform="rotate(14)"><g class="bc-petal-open bc-p-hi1"><use href="#bc-def-petal-inner"/></g></g>
        <g transform="rotate(86)"><g class="bc-petal-open bc-p-hi2"><use href="#bc-def-petal-inner"/></g></g>
        <g transform="rotate(158)"><g class="bc-petal-open bc-p-hi3"><use href="#bc-def-petal-inner"/></g></g>
        <g transform="rotate(230)"><g class="bc-petal-open bc-p-hi4"><use href="#bc-def-petal-inner"/></g></g>
        <g transform="rotate(302)"><g class="bc-petal-open bc-p-hi5"><use href="#bc-def-petal-inner"/></g></g>

        <!-- Morandi Rose-Ivory Stamen Heart -->
        <g class="bc-stamen-bloom bc-st-hero"><use href="#bc-def-stamens"/></g>
      </g>
    </g>

    <!-- ==================== 6. GENTLY DRIFTING TRANSLUCENT CAMELLIA PETALS (落瓣常驻) ==================== -->
    <g transform="translate(362, 152)">
      <g class="bc-drift-petal-1">
        <path d="M 0 0 C -3.8 -2.4, -5.6 -7.8, -2.2 -10.8 C 0 -12.6, 2.6 -10.8, 3.5 -7.2 C 4.1 -3.8, 2.1 -1, 0 0 Z" fill="url(#bc-petal-outer-grad)" stroke="#8C3F50" stroke-opacity="0.32" stroke-width="0.48"/>
      </g>
    </g>
    <g transform="translate(436, 260)">
      <g class="bc-drift-petal-2">
        <path d="M 0 0 C -3.2 -2, -4.8 -6.6, -1.9 -9.4 C 0 -10.8, 2.3 -9.4, 3 -6.2 C 3.5 -3.2, 1.8 -0.8, 0 0 Z" fill="url(#bc-petal-mid-grad)" stroke="#8C3F50" stroke-opacity="0.28" stroke-width="0.45"/>
      </g>
    </g>
  </g>
</svg>`;
