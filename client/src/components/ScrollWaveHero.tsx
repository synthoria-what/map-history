import { memo, useEffect, useRef, useState } from 'react';

type GL = WebGL2RenderingContext;

interface Program {
  program: WebGLProgram;
  u: (name: string) => WebGLUniformLocation | null;
}

interface PhotoTex {
  tex: WebGLTexture;
  w: number;
  h: number;
  ready: boolean;
  img: HTMLImageElement;
}

function getGL(canvas: HTMLCanvasElement): GL | null {
  return canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
}

function isSoftwareWebGL(gl: GL): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    );
    return /swiftshader|llvmpipe|software|basic render|mesa offscreen/i.test(renderer);
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function compile(gl: GL, vsSrc: string, fsSrc: string): Program | null {
  const build = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      console.error(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = build(gl.VERTEX_SHADER, vsSrc);
  const fs = build(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    console.error(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    u: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name) ?? null;
    },
  };
}

function loadPhoto(gl: GL, src: string, onReady: () => void): PhotoTex {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([28, 26, 23, 255]),
  );

  const photo: PhotoTex = { tex, w: 1, h: 1, ready: false, img: new Image() };
  photo.img.decoding = 'async';
  photo.img.onload = async () => {
    await photo.img.decode().catch(() => {});
    if (gl.isContextLost() || !photo.img.onload) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo.img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    photo.w = photo.img.naturalWidth || 1;
    photo.h = photo.img.naturalHeight || 1;
    photo.ready = true;
    onReady();
  };
  photo.img.src = src;
  return photo;
}

function fitCanvas(
  canvas: HTMLCanvasElement,
  maxDpr: number,
  maxPixelsW: number,
  maxPixelsH: number,
): boolean {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const rawW = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const rawH = Math.max(1, Math.round(canvas.clientHeight * dpr));
  const scale = Math.min(1, maxPixelsW / rawW, maxPixelsH / rawH);
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    return true;
  }
  return false;
}

// Smooth autonomous cycle (seconds):
//   0.0 -> 2.4s: Present (uP = 0)
//   2.4 -> 5.4s: Organic wave morph Present -> Past (0 -> 1)
//   5.4 -> 7.8s: Past (uP = 1)
//   7.8 -> 10.8s: Organic wave morph Past -> Present (1 -> 0)
const HOLD_SEC = 2.4;
const MORPH_SEC = 3.0;
const CYCLE_SEC = (HOLD_SEC + MORPH_SEC) * 2;

function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

function computeCycleProgress(elapsedSec: number): number {
  const t = ((elapsedSec % CYCLE_SEC) + CYCLE_SEC) % CYCLE_SEC;
  if (t < HOLD_SEC) return 0;
  if (t < HOLD_SEC + MORPH_SEC) {
    return easeInOutSine((t - HOLD_SEC) / MORPH_SEC);
  }
  if (t < HOLD_SEC * 2 + MORPH_SEC) return 1;
  return 1 - easeInOutSine((t - (HOLD_SEC * 2 + MORPH_SEC)) / MORPH_SEC);
}

const VERTEX = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
}`;

/* Autonomous organic wave crossfade (uP: 0 <-> 1) between modern and archival Chelyabinsk */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uBox;
uniform vec2 uFromSize;
uniform vec2 uToSize;
uniform float uP;
out vec4 outColor;

const float PI = 3.14159265;

vec2 cover(vec2 uv, vec2 box, vec2 img) {
  float rb = box.x / box.y;
  float ri = img.x / img.y;
  vec2 s = rb > ri ? vec2(1.0, ri / rb) : vec2(rb / ri, 1.0);
  return (uv - 0.5) * s + 0.5;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  return noise(p) * 0.52 + noise(p * 2.07 + 4.3) * 0.30 + noise(p * 4.15 + 1.9) * 0.18;
}

void main() {
  vec2 uv = vUv;
  float p = clamp(uP, 0.0, 1.0);

  if (p <= 0.0005) {
    outColor = texture(uFrom, cover(uv, uBox, uFromSize));
    return;
  }
  if (p >= 0.9995) {
    outColor = texture(uTo, cover(uv, uBox, uToSize));
    return;
  }

  float front = mix(1.30, -0.30, p);
  float distToFront = uv.y - front;

  if (distToFront < -0.54) {
    vec2 uvAOnly = (uv - 0.5) / (1.0 + 0.025 * p) + 0.5;
    outColor = texture(uFrom, cover(uvAOnly, uBox, uFromSize));
    return;
  }
  if (distToFront > 0.54) {
    vec2 uvBOnly = (uv - 0.5) / (1.0 + 0.025 * (1.0 - p)) + 0.5;
    outColor = texture(uTo, cover(uvBOnly, uBox, uToSize));
    return;
  }

  float aspect = uBox.x / max(1.0, uBox.y);
  vec2 sq = uv * vec2(aspect, 1.0);

  float organic = (fbm(sq * 1.9 + vec2(p * 0.35, -p * 0.55)) - 0.5) * 0.15;
  float ripple = sin(uv.x * 4.2 + p * 3.6) * 0.032 + sin(uv.x * 8.4 - p * 2.2) * 0.014;
  float waveCoord = uv.y + organic + ripple;

  float mask = smoothstep(front - 0.24, front + 0.24, waveCoord);

  float band = exp(-pow((waveCoord - front) / 0.16, 2.0)) * sin(p * PI);
  float angle = (organic + ripple) * 8.0;
  vec2 shift = vec2(cos(angle), sin(angle)) * 0.018 * band;

  vec2 uvA = (uv - 0.5) / (1.0 + 0.025 * p) + 0.5 + shift;
  vec2 uvB = (uv - 0.5) / (1.0 + 0.025 * (1.0 - p)) + 0.5 - shift;

  vec4 fromCol = texture(uFrom, cover(uvA, uBox, uFromSize));
  vec4 toCol = texture(uTo, cover(uvB, uBox, uToSize));

  vec4 blended = mix(fromCol, toCol, mask);
  blended.rgb += vec3(0.035, 0.028, 0.020) * band;
  outColor = blended;
}`;

const PAST_SRC = `${import.meta.env.BASE_URL}images/hero-past.jpg`;
const PRESENT_SRC = `${import.meta.env.BASE_URL}images/hero-present.jpg`;

export const ScrollWaveHero = memo(function ScrollWaveHero({
  onOpenMap,
  onOpenMapHover,
}: {
  onOpenMap: () => void;
  onOpenMapHover?: () => void;
}) {
  const heroRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressBarRef = useRef<HTMLSpanElement>(null);
  const fallbackPastRef = useRef<HTMLImageElement>(null);
  const [plainFallback, setPlainFallback] = useState(false);
  const [era, setEra] = useState<'present' | 'past'>('present');
  const [restored, setRestored] = useState(0);

  useEffect(() => {
    const heroEl = heroRef.current;
    const canvas = canvasRef.current;
    if (!heroEl || !canvas) return;

    const reduced = prefersReducedMotion();
    const gl = reduced ? null : getGL(canvas);

    let lastEra: 'present' | 'past' = 'present';
    setEra('present');

    const updateBar = (p: number) => {
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.max(0.04, p)})`;
      }
      const nextEra: 'present' | 'past' = p >= 0.5 ? 'past' : 'present';
      if (nextEra !== lastEra) {
        lastEra = nextEra;
        setEra(nextEra);
      }
    };
    updateBar(0);

    // Non-WebGL2 or reduced-motion fallback
    if (!gl) {
      setPlainFallback(true);
      if (reduced) {
        if (fallbackPastRef.current) fallbackPastRef.current.style.opacity = '0';
        return;
      }

      let rafId = 0;
      let onScreen = true;
      let elapsedSec = 0;
      let lastNow = 0;

      const tickFallback = (now: number) => {
        if (lastNow) {
          elapsedSec += Math.min(0.05, (now - lastNow) / 1000);
        }
        lastNow = now;
        const p = computeCycleProgress(elapsedSec);
        if (fallbackPastRef.current) {
          fallbackPastRef.current.style.opacity = String(p);
        }
        updateBar(p);
        if (onScreen && !document.hidden) {
          rafId = requestAnimationFrame(tickFallback);
        } else {
          rafId = 0;
          lastNow = 0;
        }
      };

      const wakeFallback = () => {
        if (!rafId && onScreen && !document.hidden) {
          rafId = requestAnimationFrame(tickFallback);
        }
      };

      const io = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry.isIntersecting;
          if (onScreen) wakeFallback();
        },
        { threshold: 0.01 },
      );
      io.observe(heroEl);

      const onVis = () => {
        if (!document.hidden) wakeFallback();
      };
      document.addEventListener('visibilitychange', onVis);
      wakeFallback();

      return () => {
        cancelAnimationFrame(rafId);
        io.disconnect();
        document.removeEventListener('visibilitychange', onVis);
      };
    }

    const program = compile(gl, VERTEX, FRAGMENT);
    if (!program) {
      setPlainFallback(true);
      return;
    }

    setPlainFallback(false);
    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => setRestored((n) => n + 1);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    const softRenderer = isSoftwareWebGL(gl);
    const maxDpr = softRenderer ? 0.65 : 1.25;
    const maxW = softRenderer ? 960 : 1920;
    const maxH = softRenderer ? 540 : 1080;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program.program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uBoxLoc = program.u('uBox');
    const uFromSizeLoc = program.u('uFromSize');
    const uToSizeLoc = program.u('uToSize');
    const uPLoc = program.u('uP');

    gl.useProgram(program.program);
    gl.uniform1i(program.u('uFrom'), 0);
    gl.uniform1i(program.u('uTo'), 1);

    let onScreen = true;
    let rafId = 0;
    let resizeRafId = 0;
    let lastNow = 0;
    let elapsedSec = 0;
    let currentP = 0;
    let lastDrawnP = -1;

    const syncViewport = () => {
      if (gl.isContextLost()) return;
      fitCanvas(canvas, maxDpr, maxW, maxH);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program.program);
      gl.uniform2f(uBoxLoc, canvas.width, canvas.height);
      lastDrawnP = -1;
    };

    const draw = (force = false) => {
      if (gl.isContextLost()) return;
      if (!force && Math.abs(currentP - lastDrawnP) < 0.0004) return;
      lastDrawnP = currentP;
      gl.useProgram(program.program);
      gl.bindVertexArray(vao);
      gl.uniform1f(uPLoc, currentP);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const bindPhotosAndDraw = () => {
      if (gl.isContextLost()) return;
      gl.useProgram(program.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, photoPresent.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, photoPast.tex);
      gl.uniform2f(uFromSizeLoc, photoPresent.w, photoPresent.h);
      gl.uniform2f(uToSizeLoc, photoPast.w, photoPast.h);
      draw(true);
    };

    const photoPast = loadPhoto(gl, PAST_SRC, bindPhotosAndDraw);
    const photoPresent = loadPhoto(gl, PRESENT_SRC, bindPhotosAndDraw);

    syncViewport();
    bindPhotosAndDraw();

    const tick = (now: number) => {
      if (lastNow) {
        elapsedSec += Math.min(0.05, (now - lastNow) / 1000);
      }
      lastNow = now;

      currentP = computeCycleProgress(elapsedSec);
      draw();
      updateBar(currentP);

      if (onScreen && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
        lastNow = 0;
      }
    };

    const wake = () => {
      if (!rafId && onScreen && !document.hidden) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        syncViewport();
        draw(true);
        wake();
      });
    };

    const onVisibility = () => {
      if (!document.hidden) wake();
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting;
        if (onScreen) {
          draw(true);
          wake();
        }
      },
      { threshold: 0.01 },
    );
    io.observe(heroEl);

    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    wake();

    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(resizeRafId);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      photoPast.img.onload = null;
      photoPresent.img.onload = null;
      gl.deleteTexture(photoPast.tex);
      gl.deleteTexture(photoPresent.tex);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program.program);
    };
  }, [restored]);

  const handleScrollDown = () => {
    const target = document.getElementById('home-below');
    if (target) {
      target.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      return;
    }
    window.scrollTo({
      top: window.innerHeight,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };

  return (
    <section
      ref={heroRef}
      className="hero-stage"
      aria-label="Культурный Челябинск — автоматический переход современности и исторического архива"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`hero-canvas ${plainFallback ? 'hero-hidden' : ''}`}
      />

      {plainFallback && (
        <div className="hero-fallback-stack" aria-hidden="true">
          <img
            src={PRESENT_SRC}
            alt=""
            width={1024}
            height={704}
            fetchPriority="high"
            className="hero-fallback-img"
          />
          <img
            ref={fallbackPastRef}
            src={PAST_SRC}
            alt=""
            width={800}
            height={533}
            decoding="async"
            className="hero-fallback-img"
            style={{ opacity: 0 }}
          />
        </div>
      )}

      {/* Editorial darkening scrim so typography holds >11:1 contrast */}
      <div className="hero-scrim" aria-hidden="true" />

      <div className="hero-inner">
        <div className="hero-copy">
          <h1 className="hero-title tabular-nums">Культурный Челябинск — 2027</h1>
          <p className="hero-tagline">Челябинск — это не только про заводы</p>
          <button
            type="button"
            className="hero-cta"
            onMouseEnter={onOpenMapHover}
            onFocus={onOpenMapHover}
            onClick={onOpenMap}
          >
            Открыть карту
            <svg aria-hidden="true" viewBox="0 0 16 16" className="hero-cta-arrow">
              <path
                d="M3 8h10M9 4l4 4-4 4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        {/* Bottom bar: live auto-morph era status + prominent animated scroll-down cue */}
        <div className="hero-bottom-area">
          <button
            type="button"
            className="hero-down-cue"
            onClick={handleScrollDown}
            aria-label="Листайте вниз, чтобы узнать больше о проекте"
          >
            <span className="hero-down-label">Листайте вниз</span>
            <span className="hero-down-circle" aria-hidden="true">
              <svg viewBox="0 0 32 32" className="hero-down-svg">
                <path
                  d="M7 9l9 9 9-9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="hero-down-chevron-top"
                />
                <path
                  d="M7 17l9 9 9-9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="hero-down-chevron-bottom"
                />
              </svg>
            </span>
          </button>

          <div className="hero-scroll-bar">
            <div className="hero-progress-wrap" aria-live="off">
              <span className={`hero-epoch-label ${era === 'present' ? 'is-active' : ''}`}>
                Настоящее · 2027
              </span>
              <span className="hero-progress-track" aria-hidden="true">
                <span ref={progressBarRef} className="hero-progress-fill" />
              </span>
              <span className={`hero-epoch-label ${era === 'past' ? 'is-active' : ''}`}>
                Исторический архив
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
