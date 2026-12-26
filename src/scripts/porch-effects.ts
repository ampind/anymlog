export interface BlurSegment {
  text: string;
  className?: string;
}

interface MagnetItem {
  btn: HTMLElement;
  label: HTMLElement | null;
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  ts: number;
  cs: number;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const shaW = new Uint32Array(64);
const PAUSE_PUNCT = new Set(['，', '。', '、', '；', '：', ',', '.']);

function sha256FirstWordAscii(ascii: string): number {
  const len = ascii.length;
  shaW.fill(0);
  for (let i = 0; i < len; i++) {
    shaW[i >> 2] |= (ascii.charCodeAt(i) & 0xff) << (24 - (i & 3) * 8);
  }
  shaW[len >> 2] |= 0x80 << (24 - (len & 3) * 8);
  shaW[15] = len * 8;

  for (let i = 16; i < 64; i++) {
    const w15 = shaW[i - 15];
    const w2 = shaW[i - 2];
    const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
    const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
    shaW[i] = (shaW[i - 16] + s0 + shaW[i - 7] + s1) >>> 0;
  }

  let a = 0x6a09e667;
  let b = 0xbb67ae85;
  let c = 0x3c6ef372;
  let d = 0xa54ff53a;
  let e = 0x510e527f;
  let f = 0x9b05688c;
  let g = 0x1f83d9ab;
  let h = 0x5be0cd19;

  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const temp1 = (h + S1 + ch + SHA256_K[i] + shaW[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const temp2 = (S0 + maj) >>> 0;

    h = g;
    g = f;
    f = e;
    e = (d + temp1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (temp1 + temp2) >>> 0;
  }

  return (0x6a09e667 + a) >>> 0;
}

export function createPorchPowSolver(nonce: string, difficulty: number): () => Promise<string> {
  let powPromise: Promise<string> | null = null;
  return function ensureSilentPow(): Promise<string> {
    if (powPromise) return powPromise;
    if (!nonce || difficulty <= 0) return Promise.resolve('0');

    powPromise = new Promise((resolve) => {
      let counter = 0;
      const prefix = `${nonce}:`;
      const BATCH = 1024;

      function step() {
        const end = counter + BATCH;
        while (counter < end) {
          const candidate = counter.toString(36);
          const h0 = sha256FirstWordAscii(prefix + candidate);
          if (Math.clz32(h0) >= difficulty) {
            resolve(candidate);
            return;
          }
          counter++;
        }
        setTimeout(step, 0);
      }
      setTimeout(step, 16);
    });
    return powPromise;
  };
}

export function runPorchBlurText(
  container: HTMLElement | null,
  segments: BlurSegment[],
  reduceMotion: boolean,
  opts: { startDelay?: number; charStep?: number; punctPause?: number } = {}
): number {
  if (!container) return 0;
  const startDelay = opts.startDelay ?? 0;
  const charStep = opts.charStep ?? 38;
  const punctPause = opts.punctPause ?? 140;

  const fullLabel = segments.map((s) => s.text).join('');
  container.setAttribute('aria-label', fullLabel);
  container.textContent = '';

  if (reduceMotion) {
    segments.forEach((seg) => {
      const span = document.createElement('span');
      if (seg.className) span.className = seg.className;
      span.textContent = seg.text;
      container.appendChild(span);
    });
    return startDelay;
  }

  let timelineCursor = startDelay;
  const charDuration = 540;

  segments.forEach((seg) => {
    const chars = Array.from(seg.text);
    chars.forEach((ch) => {
      const span = document.createElement('span');
      span.className = seg.className ? `ink-char ${seg.className}` : 'ink-char';
      span.setAttribute('aria-hidden', 'true');
      span.textContent = ch === ' ' ? '\u00A0' : ch;
      span.style.opacity = '0';
      container.appendChild(span);

      const charDelay = timelineCursor;
      span.animate(
        [
          {
            opacity: 0,
            filter: 'blur(9px)',
            transform: 'translate3d(0, 5px, 0) scale(0.98)',
          },
          {
            opacity: 1,
            filter: 'blur(0px)',
            transform: 'translate3d(0, 0, 0) scale(1)',
          },
        ],
        {
          duration: charDuration,
          delay: charDelay,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );

      timelineCursor += charStep + (PAUSE_PUNCT.has(ch) ? punctPause : 0);
    });
  });

  return timelineCursor + charDuration * 0.65;
}

export function initPorchMagnets(reduceMotion: boolean): void {
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
  if (reduceMotion || !hasFinePointer) return;

  const FIELD_PADDING = 48;
  const MAX_X = 4.0;
  const MAX_Y = 3.2;

  const magnets: MagnetItem[] = Array.from(
    document.querySelectorAll<HTMLElement>('.magnetic-btn')
  ).map((btn) => ({
    btn,
    label: btn.querySelector<HTMLElement>('span'),
    tx: 0,
    ty: 0,
    cx: 0,
    cy: 0,
    ts: 1,
    cs: 1,
  }));

  let rafId = 0;

  function tickMagnets() {
    let active = false;
    for (const m of magnets) {
      m.cx += (m.tx - m.cx) * 0.18;
      m.cy += (m.ty - m.cy) * 0.18;
      m.cs += (m.ts - m.cs) * 0.24;

      if (
        Math.abs(m.tx - m.cx) > 0.02 ||
        Math.abs(m.ty - m.cy) > 0.02 ||
        Math.abs(m.ts - m.cs) > 0.002
      ) {
        active = true;
      } else {
        m.cx = m.tx;
        m.cy = m.ty;
        m.cs = m.ts;
      }

      m.btn.style.transform = `translate3d(${m.cx.toFixed(2)}px, ${m.cy.toFixed(2)}px, 0) scale(${m.cs.toFixed(3)})`;
      if (m.label) {
        m.label.style.transform = `translate3d(${(m.cx * 0.34).toFixed(2)}px, ${(m.cy * 0.34).toFixed(2)}px, 0)`;
      }
    }
    rafId = active ? requestAnimationFrame(tickMagnets) : 0;
  }

  function wakeMagnetLoop() {
    if (!rafId) rafId = requestAnimationFrame(tickMagnets);
  }

  window.addEventListener(
    'mousemove',
    (e) => {
      let anyChanged = false;
      for (const m of magnets) {
        const panel = m.btn.closest('.porch-panel');
        if (panel && !panel.classList.contains('is-active')) {
          if (m.tx !== 0 || m.ty !== 0) {
            m.tx = 0;
            m.ty = 0;
            anyChanged = true;
          }
          continue;
        }

        const rect = m.btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const distX = e.clientX - centerX;
        const distY = e.clientY - centerY;
        const halfW = rect.width / 2 + FIELD_PADDING;
        const halfH = rect.height / 2 + FIELD_PADDING;

        if (Math.abs(distX) <= halfW && Math.abs(distY) <= halfH) {
          const normX = distX / halfW;
          const normY = distY / halfH;
          const falloff = Math.max(0, 1 - Math.hypot(normX, normY) * 0.42);
          m.tx = Math.max(-MAX_X, Math.min(MAX_X, normX * MAX_X * 1.25 * falloff));
          m.ty = Math.max(-MAX_Y, Math.min(MAX_Y, normY * MAX_Y * 1.25 * falloff));
          anyChanged = true;
        } else if (m.tx !== 0 || m.ty !== 0) {
          m.tx = 0;
          m.ty = 0;
          anyChanged = true;
        }
      }
      if (anyChanged) wakeMagnetLoop();
    },
    { passive: true }
  );

  magnets.forEach((m) => {
    m.btn.addEventListener('mousedown', () => {
      m.ts = 0.978;
      wakeMagnetLoop();
    });
    window.addEventListener('mouseup', () => {
      if (m.ts !== 1) {
        m.ts = 1;
        wakeMagnetLoop();
      }
    });
  });
}
