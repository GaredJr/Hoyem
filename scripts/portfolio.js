(() => {
  "use strict";

  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const fastQuery = new URLSearchParams(window.location.search).has("fast");

  const hasGsap = typeof window.gsap !== "undefined" && typeof window.ScrollTrigger !== "undefined";
  const hasLenis = typeof window.Lenis !== "undefined";

  if (hasGsap) {
    window.gsap.registerPlugin(window.ScrollTrigger);
  }

  let motionPaused = reducedQuery.matches;
  let soundEnabled = false;
  let lenis = null;
  let horizontalTween = null;
  let horizontalST = null;
  let scrollVelocity = 0;
  let shaderPixelSize = 0;
  let currentSlideIdx = 0;
  let galleryMode = "focus";

  /* --------------------------------------------------------------------------
     0. Optional Web Audio Tactile Micro-Sound (OFF by default, 0 KB assets)
     -------------------------------------------------------------------------- */
  let audioCtx = null;
  const soundToggle = document.getElementById("sound-toggle");
  const soundText = soundToggle ? soundToggle.querySelector(".sound-text") : null;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playSound(kind) {
    if (!soundEnabled || motionPaused) return;
    try {
      ensureAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      if (kind === "tick") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(920, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.022);
        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.028);
      } else if (kind === "pop") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.09);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(780, now + 0.05);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      }
    } catch {
      // Ignore audio errors on locked contexts
    }
  }

  function setSoundEnabled(on) {
    soundEnabled = on;
    if (soundToggle) {
      soundToggle.setAttribute("aria-pressed", on ? "true" : "false");
      soundToggle.classList.toggle("is-on", on);
    }
    if (soundText) soundText.textContent = on ? "Lyd: på" : "Lyd: av";
    if (on) {
      ensureAudio();
      playSound("confirm");
    }
  }

  if (soundToggle) {
    soundToggle.addEventListener("click", () => setSoundEnabled(!soundEnabled));
  }

  /* --------------------------------------------------------------------------
     1. Framed Optical WebGL Shader inside #hero-portal (single WebGL context)
     -------------------------------------------------------------------------- */
  const bgCanvas = document.getElementById("bg-shader");
  const heroPortal = document.getElementById("hero-portal");
  let bgGl = null;
  let bgProgram = null;
  let bgUniforms = null;
  let portalVisible = true;
  let portalMX = 0.52;
  let portalMY = 0.48;
  let smoothMX = 0.52;
  let smoothMY = 0.48;
  let shaderTime = 0;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createQuadProgram(gl, fragSrc) {
    const vertSrc = `
      attribute vec2 a_pos;
      void main() {
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    return prog;
  }

  const PORTAL_FRAG = `
    precision mediump float;
    uniform vec2 u_res;
    uniform float u_time;
    uniform vec2 u_mouse;
    uniform float u_px;

    mat2 rot(float a) {
      float s = sin(a), c = cos(a);
      return mat2(c, -s, s, c);
    }

    float sdTorus(vec3 p, vec2 t) {
      vec2 q = vec2(length(p.xz) - t.x, p.y);
      return length(q) - t.y;
    }

    float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
      vec3 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      return length(pa - ba * h) - r;
    }

    vec2 sminMat(vec2 a, vec2 b, float k) {
      float h = clamp(0.5 + 0.5 * (b.x - a.x) / k, 0.0, 1.0);
      float d = mix(b.x, a.x, h) - k * h * (1.0 - h);
      float m = mix(b.y, a.y, h);
      return vec2(d, m);
    }

    vec2 mapScene(vec3 p) {
      // Interactive pointer + continuous studio orbit
      float mx = (u_mouse.x - 0.5) * 2.2;
      float my = (u_mouse.y - 0.5) * 1.6;
      vec3 q = p;
      q.xz *= rot(u_time * 0.42 + mx);
      q.yz *= rot(sin(u_time * 0.35) * 0.32 - my);

      // Sculptural 3D Ø: electric cobalt torus + pearl-white diagonal slash
      float ring = sdTorus(q.xzy, vec2(0.84, 0.23));
      float slash = sdCapsule(q, vec3(-0.88, -0.88, 0.0), vec3(0.88, 0.88, 0.0), 0.165);
      vec2 res = sminMat(vec2(ring, 0.0), vec2(slash, 1.0), 0.14);

      // Orbiting glossy Lusion-style chrome/cobalt/magenta spheres
      float t = u_time * 0.72;
      vec3 s1p = vec3(cos(t) * 1.18, sin(t * 1.2) * 0.68, sin(t) * 0.92);
      vec3 s2p = vec3(sin(t * 0.85 + 2.1) * 1.05, cos(t * 0.95) * 0.95, cos(t * 0.85) * 0.8);
      vec3 s3p = vec3(cos(t * 1.1 + 4.2) * 0.86, sin(t * 0.7 + 1.0) * 1.08, -sin(t * 1.1) * 0.9);

      res = sminMat(res, vec2(length(q - s1p) - 0.28, 2.0), 0.22);
      res = sminMat(res, vec2(length(q - s2p) - 0.23, 1.0), 0.18);
      res = sminMat(res, vec2(length(q - s3p) - 0.20, 0.0), 0.18);
      return res;
    }

    vec3 calcNormal(vec3 p) {
      vec2 e = vec2(0.003, 0.0);
      return normalize(vec3(
        mapScene(p + e.xyy).x - mapScene(p - e.xyy).x,
        mapScene(p + e.yxy).x - mapScene(p - e.yxy).x,
        mapScene(p + e.yyx).x - mapScene(p - e.yyx).x
      ));
    }

    void main() {
      vec2 frag = gl_FragCoord.xy;
      if (u_px > 0.5) {
        frag = floor(frag / u_px) * u_px + u_px * 0.5;
      }
      vec2 uv = frag / u_res;
      float aspect = u_res.x / max(1.0, u_res.y);
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

      // Studio dark gradient backdrop with subtle cobalt backlight
      vec3 col = mix(vec3(0.03, 0.04, 0.09), vec3(0.05, 0.09, 0.24), smoothstep(-0.6, 0.65, p.y));
      col += vec3(0.09, 0.18, 1.0) * exp(-length(p) * 2.1) * 0.42;

      vec3 ro = vec3(0.0, 0.0, 4.45);
      vec3 rd = normalize(vec3(p, -1.78));

      float t = 0.0;
      float mat = 0.0;
      bool hit = false;
      for (int i = 0; i < 42; i++) {
        vec3 pos = ro + rd * t;
        vec2 h = mapScene(pos);
        if (h.x < 0.0025) {
          hit = true;
          mat = h.y;
          break;
        }
        t += h.x;
        if (t > 7.5) break;
      }

      if (hit) {
        vec3 pos = ro + rd * t;
        vec3 n = calcNormal(pos);

        // Material albedo: 0 = Electric Cobalt, 1 = Pearl Alabaster, 2 = Glossy Obsidian Chrome
        vec3 cCobalt = vec3(0.08, 0.18, 1.0);
        vec3 cPearl = vec3(0.92, 0.94, 0.98);
        vec3 cObsidian = vec3(0.06, 0.07, 0.12);
        vec3 baseCol = mat < 1.0
          ? mix(cCobalt, cPearl, clamp(mat, 0.0, 1.0))
          : mix(cPearl, cObsidian, clamp(mat - 1.0, 0.0, 1.0));

        vec3 keyDir = normalize(vec3(0.65, 0.85, 0.7));
        vec3 rimDir = normalize(vec3(-0.85, -0.35, 0.45));
        vec3 fillDir = normalize(vec3(0.2, -0.8, 0.6));

        float diff = max(dot(n, keyDir), 0.0);
        float fill = max(dot(n, fillDir), 0.0);
        float spec = pow(max(dot(n, normalize(keyDir - rd)), 0.0), 46.0);
        float spec2 = pow(max(dot(n, normalize(rimDir - rd)), 0.0), 22.0);
        float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);

        // Soft 2-tap ambient occlusion
        float ao = clamp(mapScene(pos + n * 0.16).x / 0.16, 0.25, 1.0);

        col = baseCol * (0.16 + 0.84 * diff) * ao;
        col += vec3(0.18, 0.34, 1.0) * fill * 0.28;
        col += vec3(0.22, 0.95, 1.0) * fresnel * 0.72;
        col += vec3(1.0, 0.18, 0.46) * spec2 * 0.45;
        col += vec3(1.0, 1.0, 1.0) * spec * 1.05;
      }

      // Gentle vignette
      col *= 1.0 - smoothstep(0.55, 1.35, length(p)) * 0.32;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function initBgShader() {
    if (!bgCanvas) return;
    try {
      bgGl = bgCanvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance"
      });
      if (!bgGl) return;
      bgProgram = createQuadProgram(bgGl, PORTAL_FRAG);
      if (!bgProgram) { bgGl = null; return; }
      bgGl.useProgram(bgProgram);
      bgUniforms = {
        res: bgGl.getUniformLocation(bgProgram, "u_res"),
        time: bgGl.getUniformLocation(bgProgram, "u_time"),
        mouse: bgGl.getUniformLocation(bgProgram, "u_mouse"),
        px: bgGl.getUniformLocation(bgProgram, "u_px")
      };
      resizeBgShader(true);
    } catch {
      bgGl = null;
    }
  }

  let lastBgW = 0;
  let lastBgH = 0;

  function resizeBgShader(force = false) {
    if (!bgCanvas || !bgGl || !heroPortal) return;
    const rect = heroPortal.getBoundingClientRect();
    const scale = window.innerWidth <= 640 ? 0.55 : 0.72;
    const w = Math.max(120, Math.floor(rect.width * scale));
    const h = Math.max(120, Math.floor(rect.height * scale));
    if (!force && Math.abs(w - lastBgW) <= 2 && Math.abs(h - lastBgH) <= 2) return;
    lastBgW = w;
    lastBgH = h;
    bgCanvas.width = w;
    bgCanvas.height = h;
    bgGl.viewport(0, 0, w, h);
    drawBgShader();
  }

  function drawBgShader() {
    if (!bgGl || !bgUniforms) return;
    smoothMX += (portalMX - smoothMX) * 0.08;
    smoothMY += (portalMY - smoothMY) * 0.08;
    bgGl.useProgram(bgProgram);
    bgGl.uniform2f(bgUniforms.res, bgCanvas.width, bgCanvas.height);
    bgGl.uniform1f(bgUniforms.time, shaderTime);
    bgGl.uniform2f(bgUniforms.mouse, smoothMX, 1.0 - smoothMY);
    const scale = window.innerWidth <= 640 ? 0.55 : 0.72;
    bgGl.uniform1f(bgUniforms.px, shaderPixelSize > 0 ? Math.max(2, shaderPixelSize * scale) : 0.0);
    bgGl.drawArrays(bgGl.TRIANGLE_STRIP, 0, 4);
  }

  if (heroPortal) {
    heroPortal.addEventListener("pointermove", (e) => {
      const r = heroPortal.getBoundingClientRect();
      portalMX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      portalMY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    }, { passive: true });

    heroPortal.addEventListener("pointerleave", () => {
      portalMX = 0.52;
      portalMY = 0.48;
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        portalVisible = Boolean(entries[0] && entries[0].isIntersecting);
      }, { threshold: 0.02 }).observe(heroPortal);
    }
  }

  initBgShader();
  window.addEventListener("resize", () => resizeBgShader(false), { passive: true });

  /* --------------------------------------------------------------------------
     2. Pixel Size Control inside Hero Portal (Glatt / 6 px / 8 px / 12 px)
     -------------------------------------------------------------------------- */
  function setPixelSize(px) {
    shaderPixelSize = px;
    document.querySelectorAll(".px-btn").forEach((b) => {
      const active = Number(b.dataset.px) === px;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    playSound("tick");
    drawBgShader();
  }

  document.querySelectorAll(".px-btn").forEach((btn) => {
    btn.addEventListener("click", () => setPixelSize(Number(btn.dataset.px || 0)));
  });

  /* --------------------------------------------------------------------------
     3. Ø-blenderen Preloader (≤ 1.05s, skipped on ?fast / reduced-motion)
     -------------------------------------------------------------------------- */
  const curtain = document.getElementById("intro-curtain");
  const curtainPct = document.getElementById("curtain-pct");
  const curtainAperture = document.getElementById("curtain-aperture");
  const heroWords = document.querySelectorAll(".hero-headline .h-word");

  function revealHeroImmediate() {
    if (curtain) curtain.classList.add("is-done");
    if (hasGsap && heroWords.length) {
      window.gsap.set(heroWords, { yPercent: 0, rotateX: 0, opacity: 1 });
    }
  }

  function runApertureIntro() {
    if (!curtain || fastQuery || reducedQuery.matches || !hasGsap) {
      revealHeroImmediate();
      return;
    }

    const ring = curtain.querySelector(".glyph-ring");
    const slash = curtain.querySelector(".glyph-slash");
    const counter = { v: 0 };

    window.gsap.set(heroWords, { yPercent: 112, rotateX: -24, opacity: 0 });

    const tl = window.gsap.timeline({
      onComplete: () => {
        curtain.classList.add("is-done");
      }
    });

    tl.to(counter, {
      v: 100,
      duration: 0.56,
      ease: "power2.inOut",
      onUpdate: () => {
        if (curtainPct) curtainPct.textContent = String(Math.round(counter.v)).padStart(3, "0");
      }
    }, 0);

    if (ring) {
      tl.to(ring, { strokeDashoffset: 0, duration: 0.48, ease: "power3.out" }, 0.04);
    }
    if (slash) {
      tl.to(slash, { strokeDashoffset: 0, duration: 0.34, ease: "power2.out" }, 0.22);
    }

    // Ø rotates 18° and expands as a clean aperture portal into the Hero
    tl.to(curtainAperture, {
      rotate: 18,
      scale: 24,
      opacity: 0,
      duration: 0.54,
      ease: "power4.inOut"
    }, 0.56);

    tl.to(curtain, {
      opacity: 0,
      duration: 0.42,
      ease: "power2.out"
    }, 0.66);

    tl.to(heroWords, {
      yPercent: 0,
      rotateX: 0,
      opacity: 1,
      duration: 0.72,
      stagger: 0.065,
      ease: "power3.out"
    }, 0.68);
  }
  runApertureIntro();

  /* --------------------------------------------------------------------------
     4. Smooth Scroll (Lenis) + Unified rAF Loop (WebGL + OLED + Toybox)
     -------------------------------------------------------------------------- */
  if (hasLenis && !reducedQuery.matches) {
    lenis = new window.Lenis({
      duration: 1.08,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.5
    });
    lenis.on("scroll", (e) => {
      scrollVelocity = e.velocity || 0;
      updateAdaptiveMast();
      if (hasGsap) window.ScrollTrigger.update();
    });
  }

  function scrollToTarget(target, duration = 0.75) {
    if (lenis && !motionPaused) {
      lenis.scrollTo(target, { duration, offset: 0 });
    } else if (typeof target === "number") {
      window.scrollTo({ top: target, behavior: motionPaused ? "auto" : "smooth" });
    } else {
      const el = typeof target === "string" ? document.querySelector(target) : target;
      if (el) el.scrollIntoView({ behavior: motionPaused ? "auto" : "smooth" });
    }
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const href = link.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      playSound("tick");
      scrollToTarget(target, 0.8);
    });
  });

  /* --------------------------------------------------------------------------
     5. Draggable & Throwable Physics Sticker (#sticker-btn)
     -------------------------------------------------------------------------- */
  const sticker = document.getElementById("sticker-btn");
  const titleStage = document.getElementById("hero-title-stage");
  const stickerPhys = {
    x: 0, y: 0, vx: 0, vy: 0,
    rot: -4, dragging: false, moved: 0,
    startPX: 0, startPY: 0, startX: 0, startY: 0,
    lastPX: 0, lastPY: 0
  };

  function applyStickerTransform() {
    if (!sticker) return;
    sticker.style.transform = `translate3d(${stickerPhys.x.toFixed(1)}px, ${stickerPhys.y.toFixed(1)}px, 0) rotate(${stickerPhys.rot.toFixed(1)}deg)`;
  }

  if (sticker && titleStage) {
    sticker.addEventListener("pointerdown", (e) => {
      if (motionPaused) return;
      stickerPhys.dragging = true;
      stickerPhys.moved = 0;
      stickerPhys.vx = 0;
      stickerPhys.vy = 0;
      stickerPhys.startPX = e.clientX;
      stickerPhys.startPY = e.clientY;
      stickerPhys.lastPX = e.clientX;
      stickerPhys.lastPY = e.clientY;
      stickerPhys.startX = stickerPhys.x;
      stickerPhys.startY = stickerPhys.y;
      sticker.classList.add("is-dragging");
      try { sticker.setPointerCapture(e.pointerId); } catch {}
    });

    sticker.addEventListener("pointermove", (e) => {
      if (!stickerPhys.dragging) return;
      const dx = e.clientX - stickerPhys.startPX;
      const dy = e.clientY - stickerPhys.startPY;
      stickerPhys.moved = Math.max(stickerPhys.moved, Math.hypot(dx, dy));
      stickerPhys.vx = (e.clientX - stickerPhys.lastPX) * 0.65;
      stickerPhys.vy = (e.clientY - stickerPhys.lastPY) * 0.65;
      stickerPhys.lastPX = e.clientX;
      stickerPhys.lastPY = e.clientY;

      stickerPhys.x = Math.max(-220, Math.min(180, stickerPhys.startX + dx));
      stickerPhys.y = Math.max(-90, Math.min(140, stickerPhys.startY + dy));
      stickerPhys.rot = Math.max(-20, Math.min(20, -4 + stickerPhys.vx * 1.15));
      applyStickerTransform();
    });

    function releaseSticker() {
      if (!stickerPhys.dragging) return;
      stickerPhys.dragging = false;
      sticker.classList.remove("is-dragging");
      if (stickerPhys.moved < 6) {
        playSound("tick");
        scrollToTarget("#kontakt", 0.85);
      } else {
        playSound("pop");
      }
    }

    sticker.addEventListener("pointerup", releaseSticker);
    sticker.addEventListener("pointercancel", releaseSticker);
  }

  function stepStickerPhysics() {
    if (!sticker || stickerPhys.dragging || motionPaused) return;
    if (Math.abs(stickerPhys.vx) > 0.08 || Math.abs(stickerPhys.vy) > 0.08) {
      stickerPhys.x += stickerPhys.vx;
      stickerPhys.y += stickerPhys.vy;
      stickerPhys.vx *= 0.91;
      stickerPhys.vy *= 0.91;

      if (stickerPhys.x < -220 || stickerPhys.x > 180) {
        stickerPhys.x = Math.max(-220, Math.min(180, stickerPhys.x));
        stickerPhys.vx *= -0.6;
        playSound("pop");
      }
      if (stickerPhys.y < -90 || stickerPhys.y > 140) {
        stickerPhys.y = Math.max(-90, Math.min(140, stickerPhys.y));
        stickerPhys.vy *= -0.6;
        playSound("pop");
      }
      stickerPhys.rot += (-4 + stickerPhys.vx * 1.2 - stickerPhys.rot) * 0.14;
      applyStickerTransform();
    } else if (Math.abs(stickerPhys.rot - (-4)) > 0.15) {
      stickerPhys.rot += (-4 - stickerPhys.rot) * 0.1;
      applyStickerTransform();
    }
  }

  /* --------------------------------------------------------------------------
     6. Precision Tick Ruler + Fokus / Slit-Archive Overview + Scroll Choreography
     -------------------------------------------------------------------------- */
  const galleryEl = document.getElementById("prosjekter");
  const slides = Array.from(document.querySelectorAll(".gallery .slide"));
  const slideVisuals = Array.from(document.querySelectorAll(".gallery .slide-visual"));
  const galleryIdxEl = document.getElementById("gallery-idx");
  const galleryActiveNameEl = document.getElementById("gallery-active-name");
  const rulerTicksEl = document.getElementById("ruler-ticks");
  const rulerTrackEl = document.getElementById("ruler-track");
  const rulerNeedleEl = document.getElementById("ruler-needle");
  const rulerStops = Array.from(document.querySelectorAll(".ruler-stop"));
  const modeBtns = Array.from(document.querySelectorAll("[data-gallery-mode]"));
  const slitArchiveEl = document.getElementById("slit-archive");
  const slitPanels = Array.from(document.querySelectorAll(".slit-panel"));

  const PROJECT_META = [
    { name: "Managetic", spot: "rgba(68, 92, 255, 0.28)" },
    { name: "Vortex",    spot: "rgba(255, 118, 42, 0.24)" },
    { name: "Zero IDE",  spot: "rgba(217, 161, 102, 0.24)" },
    { name: "gESP Zero", spot: "rgba(56, 242, 255, 0.24)" },
    { name: "Blobdle",   spot: "rgba(210, 72, 255, 0.28)" }
  ];

  // Build 41 precision tick marks on ruler
  if (rulerTicksEl) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i <= 40; i++) {
      const tick = document.createElement("span");
      tick.className = "ruler-tick" + (i % 10 === 0 ? " is-major" : "");
      frag.appendChild(tick);
    }
    rulerTicksEl.appendChild(frag);
  }

  function setGallerySpotlight(colorStr) {
    if (galleryEl && colorStr) {
      galleryEl.style.setProperty("--spot-color", colorStr);
    }
  }

  function setGalleryUI(idx, progress) {
    const clampedIdx = Math.max(0, Math.min(slides.length - 1, idx));
    const clampedP = Math.max(0, Math.min(1, progress));
    if (clampedIdx !== currentSlideIdx) {
      currentSlideIdx = clampedIdx;
      playSound("tick");
    }

    if (galleryIdxEl) galleryIdxEl.textContent = String(clampedIdx + 1).padStart(2, "0");
    if (galleryActiveNameEl && PROJECT_META[clampedIdx]) {
      galleryActiveNameEl.textContent = PROJECT_META[clampedIdx].name;
    }
    if (rulerNeedleEl) {
      rulerNeedleEl.style.left = `${(clampedP * 100).toFixed(2)}%`;
    }
    rulerStops.forEach((btn, i) => {
      const active = i === clampedIdx;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (PROJECT_META[clampedIdx]) {
      setGallerySpotlight(PROJECT_META[clampedIdx].spot);
    }
  }

  function jumpToProjectIndex(idx, id) {
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    if (galleryMode === "overview") {
      setGalleryMode("focus", clamped);
      return;
    }
    const ratio = clamped / Math.max(1, slides.length - 1);
    setGalleryUI(clamped, ratio);
    if (horizontalST && window.innerWidth > 960 && !reducedQuery.matches) {
      const y = horizontalST.start + (horizontalST.end - horizontalST.start) * ratio;
      scrollToTarget(y, 0.5);
    } else {
      const slide = id ? document.querySelector(id) : slides[clamped];
      if (slide) scrollToTarget(slide, 0.5);
    }
  }

  // Ruler stop buttons
  rulerStops.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index || 0);
      jumpToProjectIndex(idx);
    });
  });

  // Direct click/drag scrubbing on the precision ruler
  if (rulerTrackEl) {
    let scrubbingRuler = false;

    function scrubFromClientX(clientX) {
      const r = rulerTrackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
      const idx = Math.round(ratio * (slides.length - 1));
      if (galleryMode === "overview") {
        setGalleryMode("focus", idx);
        return;
      }
      setGalleryUI(idx, ratio);
      if (horizontalST && window.innerWidth > 960 && !reducedQuery.matches) {
        const y = horizontalST.start + (horizontalST.end - horizontalST.start) * ratio;
        if (lenis && !motionPaused) lenis.scrollTo(y, { immediate: true });
        else window.scrollTo({ top: y });
      } else {
        const slide = slides[idx];
        if (slide) scrollToTarget(slide, 0.35);
      }
    }

    rulerTrackEl.addEventListener("pointerdown", (e) => {
      scrubbingRuler = true;
      try { rulerTrackEl.setPointerCapture(e.pointerId); } catch {}
      scrubFromClientX(e.clientX);
    });
    rulerTrackEl.addEventListener("pointermove", (e) => {
      if (!scrubbingRuler) return;
      scrubFromClientX(e.clientX);
    });
    rulerTrackEl.addEventListener("pointerup", () => { scrubbingRuler = false; });
    rulerTrackEl.addEventListener("pointercancel", () => { scrubbingRuler = false; });
  }

  // Fokus / Oversikt (Slit Archive) Mode Switcher
  function setGalleryMode(mode, targetIdx = null) {
    if (!galleryEl || !slitArchiveEl) return;
    if (mode === galleryMode && targetIdx === null) return;
    galleryMode = mode;
    galleryEl.dataset.mode = mode;

    modeBtns.forEach((b) => {
      const active = b.dataset.galleryMode === mode;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });

    playSound("tick");

    if (mode === "overview") {
      slitArchiveEl.hidden = false;
      if (horizontalST) {
        horizontalST.disable(false);
      }
      if (hasGsap) window.ScrollTrigger.refresh();
      const topY = galleryEl.getBoundingClientRect().top + window.scrollY;
      scrollToTarget(topY, 0.4);
    } else {
      slitArchiveEl.hidden = true;
      if (horizontalST) {
        horizontalST.enable(false);
      }
      if (hasGsap) window.ScrollTrigger.refresh();
      if (targetIdx !== null) {
        window.requestAnimationFrame(() => {
          const ratio = targetIdx / Math.max(1, slides.length - 1);
          setGalleryUI(targetIdx, ratio);
          if (horizontalST && window.innerWidth > 960 && !reducedQuery.matches) {
            const y = horizontalST.start + (horizontalST.end - horizontalST.start) * ratio;
            scrollToTarget(y, 0.45);
          } else if (slides[targetIdx]) {
            scrollToTarget(slides[targetIdx], 0.45);
          }
          window.setTimeout(updateAdaptiveMast, 120);
        });
      }
    }
    window.setTimeout(updateAdaptiveMast, 60);
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.galleryMode === "overview" ? "overview" : "focus";
      setGalleryMode(m);
    });
  });

  slitPanels.forEach((panel) => {
    panel.addEventListener("click", () => {
      const idx = Number(panel.dataset.slit || 0);
      setGalleryMode("focus", idx);
    });
  });

  /* --------------------------------------------------------------------------
     7. GSAP Scroll Choreography (Adaptive Header, Elastic Curves, Pinned Gallery)
     -------------------------------------------------------------------------- */
  const mastEl = document.getElementById("mast");
  const cursorEl = document.getElementById("cursor");
  const mastNavLinks = Array.from(document.querySelectorAll(".mast-nav a"));
  const statSceneEls = Array.from(document.querySelectorAll(".stat-scene"));
  const surfaceSections = [
    { el: document.getElementById("hero"), surface: "dark", nav: null },
    { el: document.getElementById("prosjekter"), surface: "dark", nav: "prosjekter" },
    { el: document.getElementById("om-meg"), surface: "light", nav: "om-meg" },
    { el: document.querySelector(".checkpoint"), surface: "dark", nav: "bonus" },
    ...statSceneEls.map((el) => ({ el, surface: el.dataset.surface || "dark", nav: "bonus" })),
    { el: document.querySelector(".toybox-section"), surface: "dark", nav: "bonus" },
    { el: document.getElementById("kontakt"), surface: "cobalt", nav: "kontakt" }
  ].filter((s) => s.el);

  function updateAdaptiveMast() {
    const probeY = 72;
    let activeSurface = "dark";
    let activeNav = null;

    // Traverse in reverse DOM order so sticky stacked scenes on top win automatically
    for (let i = surfaceSections.length - 1; i >= 0; i--) {
      const { el, surface, nav } = surfaceSections[i];
      const r = el.getBoundingClientRect();
      if (r.top <= probeY && r.bottom > probeY) {
        activeSurface = surface;
        activeNav = nav;
        break;
      }
    }

    if (mastEl && mastEl.dataset.surface !== activeSurface) {
      mastEl.dataset.surface = activeSurface;
    }
    mastNavLinks.forEach((a) => {
      a.classList.toggle("is-active", a.dataset.nav === activeNav);
    });
    if (cursorEl && cursorEl.classList.contains("is-labeled")) {
      cursorEl.classList.remove("is-labeled");
    }
  }

  window.addEventListener("scroll", updateAdaptiveMast, { passive: true });
  window.addEventListener("resize", updateAdaptiveMast, { passive: true });
  updateAdaptiveMast();

  function initScrollChoreography() {
    if (!hasGsap) return;
    const mm = window.gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Elastic curved SVG bridges (Dennis Snellenberg mechanism)
      document.querySelectorAll(".elastic-curve-path").forEach((pathEl) => {
        const bridge = pathEl.closest(".curve-bridge");
        if (!bridge) return;
        const state = { qy: 4 };
        window.gsap.to(state, {
          qy: 120,
          ease: "none",
          scrollTrigger: {
            trigger: bridge,
            start: "top 96%",
            end: "bottom 20%",
            scrub: 0.45
          },
          onUpdate: () => {
            pathEl.setAttribute("d", `M0,120 Q720,${state.qy.toFixed(1)} 1440,120 L1440,120 L0,120 Z`);
          }
        });
      });

      // Scrubbed word-by-word reading reveal in light #om-meg
      const wordScrubBlocks = document.querySelectorAll("[data-word-scrub]");
      const allScrubWords = [];
      wordScrubBlocks.forEach((p) => {
        const text = (p.textContent || "").trim();
        if (!text) return;
        const words = text.split(/\s+/);
        p.replaceChildren();
        words.forEach((w, idx) => {
          const span = document.createElement("span");
          span.className = "scrub-word";
          span.textContent = w;
          span.style.opacity = "0.24";
          p.append(span);
          if (idx < words.length - 1) p.append(" ");
          allScrubWords.push(span);
        });
      });

      if (allScrubWords.length) {
        window.gsap.to(allScrubWords, {
          opacity: 1,
          stagger: 0.04,
          ease: "none",
          scrollTrigger: {
            trigger: "#om-meg",
            start: "top 74%",
            end: "center 38%",
            scrub: 0.45
          }
        });
      }

      // Entrance slide for Rema 1000 callout card
      const remaNote = document.getElementById("rema-note");
      if (remaNote) {
        window.gsap.fromTo(remaNote, { y: 32, opacity: 0 }, {
          y: 0,
          opacity: 1,
          duration: 0.75,
          ease: "power3.out",
          scrollTrigger: {
            trigger: remaNote,
            start: "top 86%",
            once: true
          }
        });
      }

      // Scrubbed timeline beam + illuminated milestone nodes in light #om-meg
      const tlFill = document.getElementById("timeline-fill");
      const tlStage = document.querySelector(".timeline-stage");
      const tlItems = Array.from(document.querySelectorAll(".timeline-list li"));
      if (tlFill && tlStage) {
        window.gsap.to(tlFill, {
          scaleY: 1,
          ease: "none",
          scrollTrigger: {
            trigger: tlStage,
            start: "top 76%",
            end: "bottom 56%",
            scrub: 0.45,
            onUpdate: (self) => {
              const p = self.progress;
              tlItems.forEach((li, idx) => {
                const thresh = idx / Math.max(1, tlItems.length - 1);
                li.classList.toggle("is-lit", p >= thresh - 0.06);
              });
            }
          }
        });
      }

      // Checkpoint kinetic rail scrub
      const hazard1 = document.getElementById("hazard-1");
      if (hazard1) {
        window.gsap.fromTo(hazard1, { xPercent: 0 }, {
          xPercent: -18,
          ease: "none",
          scrollTrigger: {
            trigger: ".checkpoint",
            start: "top bottom",
            end: "bottom top",
            scrub: 0.5
          }
        });
      }

      // Hero scroll-directed cinema push (Lusion-style depth parallax)
      if (heroPortal) {
        window.gsap.to(heroPortal, {
          y: -36,
          scale: 1.05,
          ease: "none",
          scrollTrigger: {
            trigger: "#hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.5
          }
        });
      }
      const heroEditorial = document.querySelector(".hero-editorial");
      if (heroEditorial) {
        window.gsap.to(heroEditorial, {
          y: -26,
          ease: "none",
          scrollTrigger: {
            trigger: "#hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.5
          }
        });
      }

      // Lusion-style 3D split-word reveals on major chapter headings
      document.querySelectorAll("[data-reveal]").forEach((heading) => {
        const words = heading.querySelectorAll(".r-word");
        if (!words.length) return;
        window.gsap.set(words, { yPercent: 112, rotateX: -24, opacity: 0 });
        window.ScrollTrigger.create({
          trigger: heading,
          start: "top 86%",
          once: true,
          onEnter: () => {
            window.gsap.to(words, {
              yPercent: 0,
              rotateX: 0,
              opacity: 1,
              duration: 0.82,
              stagger: 0.08,
              ease: "power3.out"
            });
          }
        });
      });

      // 5 Fullscreen Cinematic Stat Scenes: sticky typography parallax, opposing ghost echoes & motifs
      statSceneEls.forEach((scene, i) => {
        const nextScene = statSceneEls[i + 1] || document.querySelector(".toybox-section");
        const centerContent = scene.querySelector(".stat-scene-center");
        if (nextScene && centerContent) {
          window.gsap.to(centerContent, {
            y: -42,
            ease: "none",
            scrollTrigger: {
              trigger: nextScene,
              start: "top 75%",
              end: "top top",
              scrub: 0.4
            }
          });
        }

        const ghostEcho = scene.querySelector(".stat-ghost-echo");
        if (ghostEcho) {
          window.gsap.fromTo(ghostEcho, { xPercent: 8 }, {
            xPercent: -12,
            ease: "none",
            scrollTrigger: {
              trigger: scene,
              start: "top bottom",
              end: "bottom top",
              scrub: 0.65
            }
          });
        }
      });

      // Bespoke per-scene background motifs
      const robloxBlks = document.querySelectorAll(".motif-blocks .blk");
      if (robloxBlks.length) {
        window.gsap.to(robloxBlks, {
          y: -64,
          rotate: (idx) => (idx % 2 === 0 ? 32 : -34),
          ease: "none",
          scrollTrigger: {
            trigger: ".stat-scene-roblox",
            start: "top bottom",
            end: "bottom top",
            scrub: 0.6
          }
        });
      }

      const voxels = document.querySelector(".motif-voxels");
      if (voxels) {
        window.gsap.fromTo(voxels, { y: 46 }, {
          y: -52,
          ease: "none",
          scrollTrigger: {
            trigger: ".stat-scene-minecraft",
            start: "top bottom",
            end: "bottom top",
            scrub: 0.6
          }
        });
      }

      const ytBar = document.getElementById("yt-scrubber-fill");
      const ytTimecode = document.getElementById("yt-timecode");
      if (ytBar) {
        window.gsap.fromTo(ytBar, { scaleX: 0.08 }, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: ".stat-scene-youtube",
            start: "top 80%",
            end: "bottom 20%",
            scrub: 0.4,
            onUpdate: (self) => {
              if (ytTimecode) {
                const secs = Math.round(self.progress * 60);
                ytTimecode.textContent = secs >= 60 ? "01:00" : `00:${String(secs).padStart(2, "0")}`;
              }
            }
          }
        });
      }
    });

    // Desktop Pinned Horizontal Gallery (Fokus-modus)
    mm.add("(min-width: 961px) and (prefers-reduced-motion: no-preference)", () => {
      const track = document.getElementById("gallery-track");
      if (!track || !galleryEl || slides.length < 2) return;

      const getDist = () => Math.max(0, track.scrollWidth - window.innerWidth);

      horizontalTween = window.gsap.to(track, {
        x: () => -getDist(),
        ease: "none",
        scrollTrigger: {
          trigger: galleryEl,
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          end: () => "+=" + getDist(),
          onUpdate: (self) => {
            if (galleryMode !== "focus") return;
            const p = self.progress;
            const idx = Math.min(slides.length - 1, Math.round(p * (slides.length - 1)));
            setGalleryUI(idx, p);

            // Jesper-inspired velocity-reactive 3D gallery bend
            const lean = Math.max(-7, Math.min(7, scrollVelocity * 0.2));
            const skew = Math.max(-2.2, Math.min(2.2, scrollVelocity * 0.06));
            slideVisuals.forEach((v) => {
              v.style.transform = `perspective(1100px) rotateY(${lean.toFixed(2)}deg) skewX(${skew.toFixed(2)}deg)`;
            });
          }
        }
      });
      horizontalST = horizontalTween.scrollTrigger;

      // Slide 01 entry vertically off #prosjekter
      window.gsap.from(".slide-managetic .phone-aperture", {
        y: 42,
        scale: 0.92,
        opacity: 0.45,
        scrollTrigger: {
          trigger: galleryEl,
          start: "top 80%",
          end: "top 18%",
          scrub: 0.45
        }
      });

      // Slides 02..05 clip-path & ghost-number parallax off containerAnimation
      slides.slice(1).forEach((slide) => {
        const ghost = slide.querySelector(".slide-ghost-num");
        const aperture = slide.querySelector(".zero-chassis, .device-aperture, .vx-monolith, .blob-stage-box");
        if (ghost) {
          window.gsap.fromTo(ghost, { x: 100 }, {
            x: -100,
            ease: "none",
            scrollTrigger: {
              trigger: slide,
              containerAnimation: horizontalTween,
              start: "left right",
              end: "right left",
              scrub: true
            }
          });
        }
        if (aperture) {
          window.gsap.fromTo(aperture,
            { clipPath: "inset(7% 7% 7% 7% round 16px)", scale: 0.94 },
            {
              clipPath: "inset(0% 0% 0% 0% round 16px)",
              scale: 1,
              ease: "power2.out",
              scrollTrigger: {
                trigger: slide,
                containerAnimation: horizontalTween,
                start: "left 86%",
                end: "left 28%",
                scrub: 0.45
              }
            }
          );
        }
      });

      return () => {
        horizontalTween = null;
        horizontalST = null;
        slideVisuals.forEach((v) => { v.style.transform = ""; });
      };
    });

    // Mobile vertical slide observer to keep ruler synced on 390px
    mm.add("(max-width: 960px)", () => {
      slides.forEach((slide, idx) => {
        window.ScrollTrigger.create({
          trigger: slide,
          start: "top 55%",
          end: "bottom 45%",
          onEnter: () => setGalleryUI(idx, idx / Math.max(1, slides.length - 1)),
          onEnterBack: () => setGalleryUI(idx, idx / Math.max(1, slides.length - 1))
        });
      });
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => window.ScrollTrigger.refresh());
    }
  }
  initScrollChoreography();

  /* --------------------------------------------------------------------------
     8. Project Interactions: Managetic sheen, Vortex live tokens, Zero IDE, gESP, Blobdle
     -------------------------------------------------------------------------- */
  // 01: Managetic pointer-tracked glass reflection
  const phoneAperture = document.querySelector(".phone-aperture");
  if (phoneAperture && finePointer.matches) {
    phoneAperture.addEventListener("pointermove", (e) => {
      const r = phoneAperture.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      phoneAperture.style.setProperty("--spec-x", `${x.toFixed(1)}%`);
      phoneAperture.style.setProperty("--spec-y", `${y.toFixed(1)}%`);
    }, { passive: true });
  }

  // 02: Vortex live interactive literals + Run button
  const vxA = document.getElementById("vx-a");
  const vxB = document.getElementById("vx-b");
  const vxC = document.getElementById("vx-c");
  const vxName = document.getElementById("vx-name");
  const runVxBtn = document.getElementById("run-vx");
  const vxResult = document.getElementById("vx-result");

  const vxCycles = {
    a: [10, 42, 7, 100],
    b: [20, 15, 8, 30],
    c: [3, 2, 4, 5],
    name: ["Vortex", "Rust", "Oslo", "hoyem.dev"]
  };
  const vxState = { a: 0, b: 0, c: 0, name: 0 };

  function evalVortex(animate = true) {
    if (!vxResult) return;
    const a = vxCycles.a[vxState.a];
    const b = vxCycles.b[vxState.b];
    const c = vxCycles.c[vxState.c];
    const nm = vxCycles.name[vxState.name];
    const sum = a + b * c;
    vxResult.textContent = `${sum}\n${nm}`;
    playSound("confirm");
    if (animate && !motionPaused && !reducedQuery.matches && vxResult.animate) {
      vxResult.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200 });
    }
  }

  if (runVxBtn) runVxBtn.addEventListener("click", () => evalVortex(true));
  if (vxA) vxA.addEventListener("click", () => {
    vxState.a = (vxState.a + 1) % vxCycles.a.length;
    vxA.textContent = String(vxCycles.a[vxState.a]);
    evalVortex(true);
  });
  if (vxB) vxB.addEventListener("click", () => {
    vxState.b = (vxState.b + 1) % vxCycles.b.length;
    vxB.textContent = String(vxCycles.b[vxState.b]);
    evalVortex(true);
  });
  if (vxC) vxC.addEventListener("click", () => {
    vxState.c = (vxState.c + 1) % vxCycles.c.length;
    vxC.textContent = String(vxCycles.c[vxState.c]);
    evalVortex(true);
  });
  if (vxName) vxName.addEventListener("click", () => {
    vxState.name = (vxState.name + 1) % vxCycles.name.length;
    vxName.textContent = `"${vxCycles.name[vxState.name]}"`;
    evalVortex(true);
  });

  // 03: Zero IDE theme switcher synced to exhibition spotlight
  const zeroThemeMap = {
    ember:  { accent: "#d9a166", badge: "EMBER",  spot: "rgba(217, 161, 102, 0.28)" },
    ink:    { accent: "#8ea0d6", badge: "INK",    spot: "rgba(116, 138, 224, 0.28)" },
    marine: { accent: "#45dce8", badge: "MARINE", spot: "rgba(69, 220, 232, 0.28)" },
    paper:  { accent: "#ece3cf", badge: "PAPER",  spot: "rgba(236, 227, 207, 0.24)" }
  };
  const zeroChassis = document.getElementById("zero-chassis");
  const zeroThemeChip = document.getElementById("zero-theme-chip");

  document.querySelectorAll(".zero-theme-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.ztheme || "ember";
      const cfg = zeroThemeMap[key];
      if (!cfg) return;
      document.querySelectorAll(".zero-theme-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      if (zeroChassis) zeroChassis.style.setProperty("--zero-accent", cfg.accent);
      if (zeroThemeChip) zeroThemeChip.textContent = cfg.badge;
      PROJECT_META[2].spot = cfg.spot;
      setGallerySpotlight(cfg.spot);
      playSound("tick");
    });
  });

  // 04: gESP Zero live OLED oscilloscope (pauses when offscreen)
  const oledChannels = {
    cpu: { text: "CPU 38 %", fill: 0.38, freq: 2.2, amp: 12, base: 0.56 },
    gpu: { text: "GPU 42 %", fill: 0.42, freq: 3.6, amp: 15, base: 0.48 },
    ram: { text: "RAM 8,8 / 32 GB", fill: 0.275, freq: 0.9, amp: 4, base: 0.66 }
  };
  let activeOledChannel = "cpu";
  let oledVisible = false;
  const oledReadout = document.getElementById("oled-readout");
  const oledMeterFill = document.getElementById("oled-meter-fill");
  const oledScopeEl = document.getElementById("oled-scope");
  const oledScopeCtx = oledScopeEl ? oledScopeEl.getContext("2d") : null;

  if (oledScopeEl && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      oledVisible = Boolean(entries[0] && entries[0].isIntersecting);
    }, { threshold: 0.05 }).observe(oledScopeEl);
  }

  function drawOledScope() {
    if (!oledScopeEl || !oledScopeCtx) return;
    const cfg = oledChannels[activeOledChannel] || oledChannels.cpu;
    const w = oledScopeEl.width;
    const h = oledScopeEl.height;
    oledScopeCtx.clearRect(0, 0, w, h);

    oledScopeCtx.strokeStyle = "rgba(56, 242, 255, 0.14)";
    oledScopeCtx.lineWidth = 1;
    oledScopeCtx.beginPath();
    oledScopeCtx.moveTo(0, h * 0.5);
    oledScopeCtx.lineTo(w, h * 0.5);
    oledScopeCtx.stroke();

    oledScopeCtx.strokeStyle = "#38f2ff";
    oledScopeCtx.lineWidth = 2;
    oledScopeCtx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const t = (x / w) * Math.PI * 2 * cfg.freq + shaderTime * 2.4;
      const y = h * cfg.base + Math.sin(t) * cfg.amp + Math.cos(t * 2.3 + 0.7) * (cfg.amp * 0.32);
      const cy = Math.max(4, Math.min(h - 4, y));
      if (x === 0) oledScopeCtx.moveTo(x, cy);
      else oledScopeCtx.lineTo(x, cy);
    }
    oledScopeCtx.stroke();
  }
  drawOledScope();

  document.querySelectorAll(".oled-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ch = btn.dataset.channel || "cpu";
      const cfg = oledChannels[ch];
      if (!oledReadout || !cfg) return;
      activeOledChannel = ch;
      document.querySelectorAll(".oled-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      oledReadout.textContent = cfg.text;
      if (oledMeterFill) oledMeterFill.style.transform = `scaleX(${cfg.fill})`;
      playSound("tick");
      drawOledScope();
    });
  });

  // 05: Blobdle eyes, toss, bounce counter & spotlight pulse
  const blobSlide = document.getElementById("blobdle");
  const blobEl = document.getElementById("blob-creature");
  const rollBtn = document.getElementById("roll");
  const traitsEl = document.getElementById("traits");
  const blobBouncesEl = document.getElementById("blob-bounces");
  const blobBodies = [
    ["Jelly", "49% 57% 43% 38%"],
    ["Pebble", "59% 47% 44% 55%"],
    ["Droplet", "68% 27% 54% 41%"],
    ["Pillow", "34% 38% 31% 35%"]
  ];
  const blobColors = [
    ["Lilac", 260],
    ["Mint", 155],
    ["Peach", 20],
    ["Lemon", 49],
    ["Sky", 208]
  ];
  const blobAuras = [
    ["Soft glow", 36],
    ["Halo", 64],
    ["Quiet", 12]
  ];
  let blobStep = 0;

  if (blobSlide && blobEl && finePointer.matches) {
    blobSlide.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = blobEl.getBoundingClientRect();
      const dx = Math.max(-5, Math.min(5, (e.clientX - (r.left + r.width / 2)) / 24));
      const dy = Math.max(-4, Math.min(4, (e.clientY - (r.top + r.height / 2)) / 24));
      blobEl.style.setProperty("--eye-x", `${dx.toFixed(1)}px`);
      blobEl.style.setProperty("--eye-y", `${dy.toFixed(1)}px`);
    });
  }

  function applyBlobRoll() {
    if (!blobSlide || !blobEl || !traitsEl) return;
    blobStep += 1;
    const body = blobBodies[blobStep % blobBodies.length];
    const color = blobColors[(blobStep * 2) % blobColors.length];
    const aura = blobAuras[(blobStep + 1) % blobAuras.length];

    blobEl.style.borderRadius = body[1];
    blobEl.style.setProperty("--glow", `${aura[1]}px`);
    blobSlide.style.setProperty("--blob-hue", String(color[1]));
    blobSlide.style.setProperty("--light-radius", `${38 + aura[1]}%`);

    const spot = `hsla(${color[1]}, 86%, 58%, 0.28)`;
    PROJECT_META[4].spot = spot;
    setGallerySpotlight(spot);

    traitsEl.replaceChildren();
    [body[0], color[0], aura[0]].forEach((name, idx) => {
      if (idx > 0) traitsEl.append(" · ");
      const span = document.createElement("span");
      span.textContent = name;
      traitsEl.append(span);
    });
    if (blobBouncesEl) {
      blobBouncesEl.textContent = `${blobStep} trill`;
    }
    playSound("pop");
  }

  if (rollBtn && blobSlide) {
    rollBtn.addEventListener("click", () => {
      if (rollBtn.getAttribute("aria-disabled") === "true") return;
      if (motionPaused || reducedQuery.matches) {
        applyBlobRoll();
        return;
      }
      rollBtn.setAttribute("aria-disabled", "true");
      blobSlide.classList.add("is-rolling");
      window.setTimeout(applyBlobRoll, 380);
      window.setTimeout(() => {
        blobSlide.classList.remove("is-rolling");
        rollBtn.removeAttribute("aria-disabled");
      }, 660);
    });
  }

  /* --------------------------------------------------------------------------
     9. Subtle Pointer Parallax on Checkpoint Seal
     -------------------------------------------------------------------------- */
  const checkpointEl = document.querySelector(".checkpoint");
  const checkpointStamp = document.querySelector(".checkpoint-stamp");
  if (checkpointEl && checkpointStamp && finePointer.matches) {
    checkpointEl.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = checkpointEl.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      checkpointStamp.style.transform = `translate3d(${(nx * 14).toFixed(1)}px, ${(ny * 10).toFixed(1)}px, 0) rotate(${(-2.5 + nx * 4).toFixed(1)}deg)`;
    }, { passive: true });
    checkpointEl.addEventListener("pointerleave", () => {
      checkpointStamp.style.transform = "";
    });
  }

  /* --------------------------------------------------------------------------
     9b. Bulletproof Rolling Stat Counter Engine (IntersectionObserver on center)
     -------------------------------------------------------------------------- */
  function formatCineCount(val, dec, sep, suffix) {
    let txt = dec > 0 ? val.toFixed(dec).replace(".", ",") : String(Math.round(val));
    if (sep && txt.length > 3) {
      txt = txt.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    }
    return txt + suffix;
  }

  function resetStatScene(scene) {
    if (scene._rafId) {
      window.cancelAnimationFrame(scene._rafId);
      scene._rafId = 0;
    }
    scene._played = false;
    scene.querySelectorAll("[data-cine-count]").forEach((el) => {
      const dec = parseInt(el.getAttribute("data-cine-dec") || "0", 10);
      const sep = el.getAttribute("data-cine-sep") || "";
      const suffix = el.getAttribute("data-cine-suffix") || "";
      el.textContent = formatCineCount(0, dec, sep, suffix);
      el.classList.remove("is-rolling");
      el.style.transform = "";
    });
    const meter = scene.querySelector(".stat-meter-fill");
    if (meter) meter.style.transform = "scaleX(0)";
    scene.querySelectorAll(".motif-voxels span").forEach((s) => s.classList.remove("is-lit"));
    const pyEcho = scene.querySelector("#py-echo");
    if (pyEcho) pyEcho.textContent = ">>> ";
  }

  function lockStatSceneFinal(scene) {
    if (scene._rafId) {
      window.cancelAnimationFrame(scene._rafId);
      scene._rafId = 0;
    }
    scene._played = true;
    scene.querySelectorAll("[data-cine-count]").forEach((el) => {
      const target = parseFloat(el.getAttribute("data-cine-count") || "0");
      const dec = parseInt(el.getAttribute("data-cine-dec") || "0", 10);
      const sep = el.getAttribute("data-cine-sep") || "";
      const suffix = el.getAttribute("data-cine-suffix") || "";
      el.textContent = formatCineCount(target, dec, sep, suffix);
      el.classList.remove("is-rolling");
      el.style.transform = "";
    });
    const meter = scene.querySelector(".stat-meter-fill");
    if (meter) meter.style.transform = "scaleX(1)";
    scene.querySelectorAll(".motif-voxels span").forEach((s) => s.classList.add("is-lit"));
    const pyEcho = scene.querySelector("#py-echo");
    if (pyEcho) pyEcho.textContent = pyEcho.getAttribute("data-py-full") || ">>> alder = 9";
  }

  function lockAllStatCounters() {
    statSceneEls.forEach(lockStatSceneFinal);
  }

  function rollStatScene(scene) {
    if (motionPaused || reducedQuery.matches) {
      lockStatSceneFinal(scene);
      return;
    }
    if (scene._rafId) window.cancelAnimationFrame(scene._rafId);
    scene._played = true;

    const counters = Array.from(scene.querySelectorAll("[data-cine-count]")).map((el) => ({
      el,
      target: parseFloat(el.getAttribute("data-cine-count") || "0"),
      dec: parseInt(el.getAttribute("data-cine-dec") || "0", 10),
      sep: el.getAttribute("data-cine-sep") || "",
      suffix: el.getAttribute("data-cine-suffix") || ""
    }));
    const meter = scene.querySelector(".stat-meter-fill");
    const voxelBlocks = Array.from(scene.querySelectorAll(".motif-voxels span"));
    const pyEcho = scene.querySelector("#py-echo");
    const pyFull = pyEcho ? (pyEcho.getAttribute("data-py-full") || ">>> alder = 9") : "";

    const duration = 1750;
    const startTs = performance.now();
    playSound("tick");

    counters.forEach(({ el }) => el.classList.add("is-rolling"));

    function step(now) {
      const p = Math.min(1, (now - startTs) / duration);
      // Smooth dramatic ease-out so the final digits visibly slow into place with zero overshoot
      const eased = 1 - Math.pow(1 - p, 3.6);

      counters.forEach(({ el, target, dec, sep, suffix }) => {
        el.textContent = formatCineCount(target * eased, dec, sep, suffix);
        const lift = (1 - eased) * 20;
        const sc = 0.94 + eased * 0.06;
        el.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0) scale(${sc.toFixed(4)})`;
        if (p > 0.72) el.classList.remove("is-rolling");
      });

      if (meter) {
        meter.style.transform = `scaleX(${eased.toFixed(4)})`;
      }

      if (voxelBlocks.length) {
        const litCount = Math.floor(eased * (voxelBlocks.length + 0.5));
        for (let i = 0; i < voxelBlocks.length; i++) {
          voxelBlocks[i].classList.toggle("is-lit", i < litCount);
        }
      }

      if (pyEcho && pyFull) {
        const chars = Math.max(4, Math.round(4 + eased * (pyFull.length - 4)));
        pyEcho.textContent = pyFull.slice(0, chars);
      }

      if (p < 1 && !motionPaused) {
        scene._rafId = window.requestAnimationFrame(step);
      } else {
        scene._rafId = 0;
        lockStatSceneFinal(scene);
        playSound("confirm");
      }
    }

    scene._rafId = window.requestAnimationFrame(step);
  }

  if (statSceneEls.length) {
    if (motionPaused || reducedQuery.matches) {
      lockAllStatCounters();
    } else if ("IntersectionObserver" in window) {
      statSceneEls.forEach(resetStatScene);
      const statObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const scene = entry.target.closest(".stat-scene");
          if (!scene) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4 && !scene._played) {
            rollStatScene(scene);
          } else if (!entry.isIntersecting && entry.boundingClientRect.top > window.innerHeight * 0.85) {
            resetStatScene(scene);
          }
        });
      }, { threshold: [0, 0.4, 0.7] });

      statSceneEls.forEach((scene) => {
        const center = scene.querySelector(".stat-scene-center") || scene;
        statObserver.observe(center);
      });
    } else {
      lockAllStatCounters();
    }
  }

  /* --------------------------------------------------------------------------
     10. Procedural Toybox (#bonus-shader — 3 lightweight 2D Canvas modes)
     -------------------------------------------------------------------------- */
  const toyCanvas = document.getElementById("bonus-shader");
  const toyCtx = toyCanvas ? toyCanvas.getContext("2d") : null;
  const seedReadout = document.getElementById("terrain-seed-readout");
  const mutateBtn = document.getElementById("mutate-shader");
  const toyModeBtns = Array.from(document.querySelectorAll(".toy-btn"));

  let toyVisible = false;
  let toyMode = "swarm";
  let toySeed = 104;
  let toyMX = 0.5;
  let toyMY = 0.5;
  let toyHover = false;

  const SWARM_COLORS = ["#3c54ff", "#38f2ff", "#ff2a6d", "#d9a166", "#f4f3ee"];
  let swarmNodes = [];

  function seededRand(n) {
    const x = Math.sin(n * 127.1 + toySeed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function rebuildSwarm() {
    swarmNodes = [];
    const count = 88;
    for (let i = 0; i < count; i++) {
      swarmNodes.push({
        x: seededRand(i * 3 + 1),
        y: seededRand(i * 3 + 2),
        vx: (seededRand(i * 3 + 3) - 0.5) * 0.0022,
        vy: (seededRand(i * 3 + 4) - 0.5) * 0.0022,
        r: 2.2 + seededRand(i * 3 + 5) * 4.4,
        col: SWARM_COLORS[i % SWARM_COLORS.length]
      });
    }
  }
  rebuildSwarm();

  if (toyCanvas) {
    toyCanvas.addEventListener("pointermove", (e) => {
      const r = toyCanvas.getBoundingClientRect();
      toyMX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      toyMY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      toyHover = true;
    }, { passive: true });

    toyCanvas.addEventListener("pointerleave", () => {
      toyHover = false;
    });

    toyCanvas.addEventListener("pointerdown", () => {
      // Impulse burst in swarm mode
      if (toyMode === "swarm") {
        swarmNodes.forEach((n) => {
          const dx = n.x - toyMX;
          const dy = n.y - toyMY;
          const dist = Math.max(0.06, Math.hypot(dx, dy));
          n.vx += (dx / dist) * 0.011;
          n.vy += (dy / dist) * 0.011;
        });
        playSound("pop");
      } else {
        mutateToySeed();
      }
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        toyVisible = Boolean(entries[0] && entries[0].isIntersecting);
      }, { threshold: 0.04 }).observe(toyCanvas);
    }
  }

  function drawSwarm(w, h) {
    toyCtx.fillStyle = "rgba(4, 5, 10, 0.22)";
    toyCtx.fillRect(0, 0, w, h);

    // Three wide drifting attractors across the canvas so the constellation spans full width
    const attractors = [
      { x: 0.22 + Math.cos(shaderTime * 0.55) * 0.1, y: 0.48 + Math.sin(shaderTime * 0.72) * 0.24 },
      { x: 0.50 + Math.sin(shaderTime * 0.48) * 0.12, y: 0.52 + Math.cos(shaderTime * 0.64) * 0.22 },
      { x: 0.78 + Math.cos(shaderTime * 0.62 + 1.4) * 0.1, y: 0.48 + Math.sin(shaderTime * 0.58 + 2.0) * 0.24 }
    ];

    for (let i = 0; i < swarmNodes.length; i++) {
      const n = swarmNodes[i];
      const home = toyHover ? { x: toyMX, y: toyMY } : attractors[i % attractors.length];
      const dx = home.x - n.x;
      const dy = home.y - n.y;
      const d = Math.max(0.06, Math.hypot(dx, dy));

      if (!motionPaused) {
        const pull = toyHover ? 0.00024 : 0.00016;
        const swirl = toyHover ? 0.00022 : 0.00019;
        // Soft orbital radius repulsion so particles form an airy cloud rather than collapsing
        const repulse = d < 0.14 ? -0.00028 : 0;
        n.vx += (dx / d) * (pull + repulse) - (dy / d) * swirl;
        n.vy += (dy / d) * (pull + repulse) + (dx / d) * swirl;
        n.vx *= 0.972;
        n.vy *= 0.972;
        n.x += n.vx;
        n.y += n.vy;

        if (n.x < 0.02 || n.x > 0.98) { n.x = Math.max(0.02, Math.min(0.98, n.x)); n.vx *= -0.7; }
        if (n.y < 0.05 || n.y > 0.95) { n.y = Math.max(0.05, Math.min(0.95, n.y)); n.vy *= -0.7; }
      }

      const px = n.x * w;
      const py = n.y * h;

      for (let j = i + 1; j < Math.min(i + 8, swarmNodes.length); j++) {
        const m = swarmNodes[j];
        const dist = Math.hypot((m.x - n.x) * w, (m.y - n.y) * h);
        if (dist < 135) {
          toyCtx.strokeStyle = `rgba(56, 242, 255, ${(1 - dist / 135) * 0.24})`;
          toyCtx.lineWidth = 1;
          toyCtx.beginPath();
          toyCtx.moveTo(px, py);
          toyCtx.lineTo(m.x * w, m.y * h);
          toyCtx.stroke();
        }
      }

      toyCtx.fillStyle = n.col;
      toyCtx.beginPath();
      toyCtx.arc(px, py, n.r, 0, Math.PI * 2);
      toyCtx.fill();
    }
  }

  function drawFlow(w, h) {
    toyCtx.fillStyle = "#04050a";
    toyCtx.fillRect(0, 0, w, h);

    const cols = 34;
    const rows = 11;
    const mx = toyHover ? toyMX : 0.5;
    const my = toyHover ? toyMY : 0.5;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const nx = (c + 0.5) / cols;
        const ny = (r + 0.5) / rows;
        const x = nx * w;
        const y = ny * h;
        const dx = nx - mx;
        const dy = ny - my;
        const dist = Math.hypot(dx, dy);
        const angle =
          Math.sin(nx * 5.2 + toySeed * 0.13 + shaderTime * 0.8) * 1.6 +
          Math.cos(ny * 4.4 - shaderTime * 0.6) * 1.4 +
          Math.atan2(dy, dx) * Math.exp(-dist * 3.8);

        const len = 16 + Math.exp(-dist * 4.5) * 18;
        const x2 = x + Math.cos(angle) * len;
        const y2 = y + Math.sin(angle) * len;

        const hot = Math.exp(-dist * 3.6);
        toyCtx.strokeStyle = hot > 0.35
          ? `rgba(255, 42, 109, ${0.35 + hot * 0.65})`
          : `rgba(56, 242, 255, ${0.22 + (nx * 0.45)})`;
        toyCtx.lineWidth = 1.6;
        toyCtx.beginPath();
        toyCtx.moveTo(x, y);
        toyCtx.lineTo(x2, y2);
        toyCtx.stroke();
      }
    }
  }

  function drawTopo(w, h) {
    toyCtx.fillStyle = "#04050a";
    toyCtx.fillRect(0, 0, w, h);

    const rows = 20;
    const cols = 72;
    const mx = toyHover ? toyMX : 0.5;
    const my = toyHover ? toyMY : 0.5;

    for (let r = 0; r < rows; r++) {
      const z = r / (rows - 1);
      const baseY = h * (0.22 + z * 0.72);
      const alpha = 0.16 + z * 0.78;
      toyCtx.strokeStyle = r % 4 === 0
        ? `rgba(255, 42, 109, ${alpha * 0.85})`
        : `rgba(56, 242, 255, ${alpha})`;
      toyCtx.lineWidth = 1 + z * 0.9;
      toyCtx.beginPath();

      for (let c = 0; c <= cols; c++) {
        const nx = c / cols;
        const x = nx * w;
        const d = Math.hypot(nx - mx, z - my);
        const wave =
          Math.sin(nx * 8.5 + z * 5.2 + toySeed * 0.25 + shaderTime * 0.9) * 18 +
          Math.cos(nx * 14.0 - z * 3.8 + toySeed * 0.11) * 9 +
          Math.exp(-d * 4.8) * -46;
        const y = baseY + wave * (0.42 + z * 0.68);
        if (c === 0) toyCtx.moveTo(x, y);
        else toyCtx.lineTo(x, y);
      }
      toyCtx.stroke();
    }
  }

  function drawToybox() {
    if (!toyCanvas || !toyCtx) return;
    const w = toyCanvas.width;
    const h = toyCanvas.height;
    if (toyMode === "swarm") drawSwarm(w, h);
    else if (toyMode === "flow") drawFlow(w, h);
    else drawTopo(w, h);
  }
  // Initial prime frame
  drawToybox();

  function mutateToySeed() {
    toySeed = 100 + ((toySeed + 37) % 899);
    if (seedReadout) seedReadout.textContent = `FRØ #${toySeed}`;
    rebuildSwarm();
    if (toyCtx && toyCanvas) {
      toyCtx.fillStyle = "#04050a";
      toyCtx.fillRect(0, 0, toyCanvas.width, toyCanvas.height);
    }
    playSound("confirm");
    drawToybox();
  }

  if (mutateBtn) mutateBtn.addEventListener("click", mutateToySeed);

  toyModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.toy || "swarm";
      toyMode = next;
      toyModeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      if (toyCtx && toyCanvas) {
        toyCtx.fillStyle = "#04050a";
        toyCtx.fillRect(0, 0, toyCanvas.width, toyCanvas.height);
      }
      playSound("tick");
      drawToybox();
    });
  });

  /* --------------------------------------------------------------------------
     10b. Living Micro-Details: Om meg Magnetic Paper Field, Oslo Clock & Spotlights
     -------------------------------------------------------------------------- */
  // Live Oslo Clock in Hero coordinates
  const osloClockEl = document.getElementById("oslo-clock");
  function updateOsloClock() {
    if (!osloClockEl) return;
    try {
      const str = new Intl.DateTimeFormat("nb-NO", {
        timeZone: "Europe/Oslo",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(new Date());
      osloClockEl.textContent = str;
    } catch {
      osloClockEl.textContent = "59.91°N";
    }
  }
  updateOsloClock();
  window.setInterval(updateOsloClock, 1000);

  // Om meg — Living Magnetic Architectural Dot-Grid + Soft Cobalt Watercolour Orbs
  const aboutSec = document.getElementById("om-meg");
  const aboutCanvas = document.getElementById("about-ambient");
  const aboutCtx = aboutCanvas ? aboutCanvas.getContext("2d") : null;
  let aboutVisible = false;
  let aboutMX = 0.65;
  let aboutMY = 0.38;
  let aboutSmoothMX = 0.65;
  let aboutSmoothMY = 0.38;
  let aboutHover = false;

  function resizeAboutCanvas() {
    if (!aboutCanvas || !aboutSec) return;
    const r = aboutSec.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width));
    const h = Math.max(320, Math.round(r.height));
    if (Math.abs(aboutCanvas.width - w) > 4 || Math.abs(aboutCanvas.height - h) > 4) {
      aboutCanvas.width = w;
      aboutCanvas.height = h;
    }
  }

  function drawAboutAmbient() {
    if (!aboutCanvas || !aboutCtx) return;
    const w = aboutCanvas.width;
    const h = aboutCanvas.height;
    if (!w || !h) return;

    const targetX = aboutHover ? aboutMX : 0.68 + Math.cos(shaderTime * 0.38) * 0.14;
    const targetY = aboutHover ? aboutMY : 0.36 + Math.sin(shaderTime * 0.46) * 0.12;
    aboutSmoothMX += (targetX - aboutSmoothMX) * 0.065;
    aboutSmoothMY += (targetY - aboutSmoothMY) * 0.065;

    aboutCtx.clearRect(0, 0, w, h);

    // Two whisper-soft drifting cobalt/sky light washes reacting to pointer
    const mx = aboutSmoothMX * w;
    const my = aboutSmoothMY * h;
    const g1 = aboutCtx.createRadialGradient(mx, my, 10, mx, my, Math.max(w, h) * 0.46);
    g1.addColorStop(0, "rgba(22, 45, 255, 0.11)");
    g1.addColorStop(0.55, "rgba(56, 172, 255, 0.05)");
    g1.addColorStop(1, "rgba(243, 242, 238, 0)");
    aboutCtx.fillStyle = g1;
    aboutCtx.fillRect(0, 0, w, h);

    const ox = w * (0.24 + Math.sin(shaderTime * 0.3) * 0.08);
    const oy = h * (0.72 + Math.cos(shaderTime * 0.35) * 0.08);
    const g2 = aboutCtx.createRadialGradient(ox, oy, 10, ox, oy, Math.max(w, h) * 0.36);
    g2.addColorStop(0, "rgba(255, 42, 109, 0.055)");
    g2.addColorStop(1, "rgba(243, 242, 238, 0)");
    aboutCtx.fillStyle = g2;
    aboutCtx.fillRect(0, 0, w, h);

    // Subtle architectural dot field that bends gently around the mouse
    const spacing = w < 640 ? 44 : 52;
    const radius = w < 640 ? 150 : 230;
    for (let y = spacing * 0.5; y < h; y += spacing) {
      for (let x = spacing * 0.5; x < w; x += spacing) {
        const dx = x - mx;
        const dy = y - my;
        const dist = Math.hypot(dx, dy);
        let px = x;
        let py = y;
        let alpha = 0.11;
        let dotR = 1.25;

        if (dist < radius && dist > 0.1) {
          const force = Math.pow(1 - dist / radius, 2);
          px += (dx / dist) * force * 24;
          py += (dy / dist) * force * 24;
          alpha = 0.11 + force * 0.42;
          dotR = 1.25 + force * 1.45;
          aboutCtx.fillStyle = `rgba(22, 45, 255, ${alpha.toFixed(3)})`;
        } else {
          aboutCtx.fillStyle = `rgba(13, 14, 20, ${alpha.toFixed(3)})`;
        }

        aboutCtx.beginPath();
        aboutCtx.arc(px, py, dotR, 0, Math.PI * 2);
        aboutCtx.fill();
      }
    }
  }

  if (aboutSec && aboutCanvas) {
    resizeAboutCanvas();
    drawAboutAmbient();
    window.addEventListener("resize", () => {
      resizeAboutCanvas();
      drawAboutAmbient();
    }, { passive: true });

    aboutSec.addEventListener("pointermove", (e) => {
      const r = aboutSec.getBoundingClientRect();
      aboutMX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      aboutMY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      aboutHover = true;
    }, { passive: true });

    aboutSec.addEventListener("pointerleave", () => {
      aboutHover = false;
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        aboutVisible = Boolean(entries[0] && entries[0].isIntersecting);
        if (aboutVisible) resizeAboutCanvas();
      }, { threshold: 0.02 }).observe(aboutSec);
    }
  }

  // Tactile micro-tilt on Rema 1000 note + click tick on timeline items
  const remaCard = document.getElementById("rema-note");
  if (remaCard && finePointer.matches) {
    remaCard.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = remaCard.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      remaCard.style.transform = `perspective(700px) rotateY(${(nx * 6).toFixed(2)}deg) rotateX(${(-ny * 5).toFixed(2)}deg) translateY(-2px)`;
    }, { passive: true });
    remaCard.addEventListener("pointerleave", () => {
      remaCard.style.transform = "";
    });
  }

  document.querySelectorAll(".timeline-list li").forEach((li) => {
    li.addEventListener("mouseenter", () => {
      if (finePointer.matches) playSound("tick");
    });
  });

  // 41-tick Ruler Dock Wave micro-interaction on hover
  if (rulerTrackEl && finePointer.matches) {
    const tickEls = Array.from(rulerTrackEl.querySelectorAll(".ruler-tick"));
    rulerTrackEl.addEventListener("pointermove", (e) => {
      if (motionPaused || !tickEls.length) return;
      const r = rulerTrackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      const hoverIdx = ratio * (tickEls.length - 1);
      tickEls.forEach((tick, i) => {
        const d = Math.abs(i - hoverIdx);
        const base = tick.classList.contains("is-major") ? 14 : 7;
        const boost = d < 4.5 ? Math.cos((d / 4.5) * Math.PI * 0.5) * 8 : 0;
        tick.style.height = `${(base + boost).toFixed(1)}px`;
      });
    }, { passive: true });

    rulerTrackEl.addEventListener("pointerleave", () => {
      tickEls.forEach((tick) => { tick.style.height = ""; });
    });
  }

  // Living Pointer Spotlights across Gallery, Checkpoint & Cobalt Contact
  const gallerySpotlightEl = document.getElementById("gallery-spotlight");
  if (galleryEl && gallerySpotlightEl && finePointer.matches) {
    galleryEl.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = galleryEl.getBoundingClientRect();
      const x = 44 + ((e.clientX - r.left) / Math.max(1, r.width)) * 34;
      const y = 32 + ((e.clientY - r.top) / Math.max(1, r.height)) * 34;
      gallerySpotlightEl.style.setProperty("--gx", `${x.toFixed(1)}%`);
      gallerySpotlightEl.style.setProperty("--gy", `${y.toFixed(1)}%`);
    }, { passive: true });
  }

  const checkpointAuraEl = document.querySelector(".checkpoint-aura");
  if (checkpointEl && checkpointAuraEl && finePointer.matches) {
    checkpointEl.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = checkpointEl.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      checkpointAuraEl.style.setProperty("--ax", `${x.toFixed(1)}%`);
      checkpointAuraEl.style.setProperty("--ay", `${y.toFixed(1)}%`);
    }, { passive: true });
  }

  const contactSec = document.getElementById("kontakt");
  if (contactSec && finePointer.matches) {
    contactSec.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = contactSec.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      contactSec.style.setProperty("--cx", `${x.toFixed(1)}%`);
      contactSec.style.setProperty("--cy", `${y.toFixed(1)}%`);
    }, { passive: true });
  }

  /* --------------------------------------------------------------------------
     11. Main Unified Animation Loop (pauses offscreen canvases automatically)
     -------------------------------------------------------------------------- */
  let lastTs = performance.now();
  function mainLoop(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    if (lenis && !motionPaused) {
      lenis.raf(now);
      scrollVelocity *= 0.9;
    }

    if (!motionPaused) {
      shaderTime += dt;
      stepStickerPhysics();
      if (portalVisible) drawBgShader();
      if (aboutVisible) drawAboutAmbient();
      if (oledVisible) drawOledScope();
      if (toyVisible) drawToybox();
    }

    window.requestAnimationFrame(mainLoop);
  }
  window.requestAnimationFrame(mainLoop);

  /* --------------------------------------------------------------------------
     12. Bevegelse av/på
     -------------------------------------------------------------------------- */
  const motionToggle = document.getElementById("motion-toggle");
  const motionText = motionToggle ? motionToggle.querySelector(".motion-text") : null;

  function setMotionPaused(paused) {
    motionPaused = paused;
    document.documentElement.classList.toggle("motion-paused", paused);
    if (motionToggle) {
      motionToggle.setAttribute("aria-pressed", paused ? "true" : "false");
      motionToggle.classList.toggle("is-on", !paused);
    }
    if (motionText) motionText.textContent = paused ? "Bevegelse: av" : "Bevegelse: på";
    if (paused) {
      if (lenis) lenis.stop();
      lockAllStatCounters();
      document.querySelectorAll(".scrub-word").forEach((w) => { w.style.opacity = "1"; });
      drawBgShader();
      drawAboutAmbient();
      drawOledScope();
      drawToybox();
    } else if (lenis) {
      lenis.start();
    }
  }

  if (motionToggle) {
    setMotionPaused(reducedQuery.matches);
    motionToggle.addEventListener("click", () => {
      playSound("tick");
      setMotionPaused(!motionPaused);
    });
  }
  reducedQuery.addEventListener("change", (e) => setMotionPaused(e.matches));

  /* --------------------------------------------------------------------------
     13. Magnetic Pull, 3D Tilt & Contextual Morphing Cursor
     -------------------------------------------------------------------------- */
  const cursorPill = document.getElementById("cursor-pill");
  let cursorShown = false;

  if (finePointer.matches) {
    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        if (motionPaused) return;
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * 0.2;
        const dy = (e.clientY - (r.top + r.height / 2)) * 0.22;
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      });
      el.addEventListener("pointerleave", () => {
        el.style.transform = "";
      });
    });

    document.querySelectorAll("[data-tilt]").forEach((box) => {
      const child = box.querySelector(".zero-chassis, .hw-frame, .aperture-frame");
      if (!child) return;
      box.addEventListener("pointermove", (e) => {
        if (motionPaused) return;
        const r = box.getBoundingClientRect();
        const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
        const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
        child.style.transform = `perspective(950px) rotateY(${(nx * 9).toFixed(2)}deg) rotateX(${(-ny * 7).toFixed(2)}deg)`;
      });
      box.addEventListener("pointerleave", () => {
        child.style.transform = "";
      });
    });

    if (cursorEl) {
      window.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        if (!cursorShown) {
          cursorShown = true;
          cursorEl.style.opacity = "1";
        }
        cursorEl.style.transform = `translate3d(${e.clientX + 14}px, ${e.clientY + 14}px, 0)`;
        const hit = e.target instanceof Element ? e.target.closest("[data-cursor]") : null;
        if (hit) {
          cursorEl.classList.add("is-labeled");
          if (cursorPill) cursorPill.textContent = hit.getAttribute("data-cursor") || "";
        } else {
          cursorEl.classList.remove("is-labeled");
        }
      }, { passive: true });

      document.addEventListener("mouseleave", () => {
        cursorEl.style.opacity = "0";
        cursorShown = false;
      });
    }
  }

  /* --------------------------------------------------------------------------
     14. Copy Email
     -------------------------------------------------------------------------- */
  const copyBtn = document.getElementById("copy-email");
  const copyFeedback = document.getElementById("copy-feedback");

  async function copyEmail() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText("contact@hoyem.dev");
      }
      playSound("confirm");
      if (copyFeedback) {
        copyFeedback.textContent = "E-posten er kopiert.";
        window.setTimeout(() => { copyFeedback.textContent = ""; }, 2500);
      }
    } catch {
      if (copyFeedback) copyFeedback.textContent = "contact@hoyem.dev";
    }
  }
  if (copyBtn) copyBtn.addEventListener("click", copyEmail);

  /* --------------------------------------------------------------------------
     15. Kommandopalett (Ctrl/⌘ K)
     -------------------------------------------------------------------------- */
  const cmdDialog = document.getElementById("cmd-palette");
  const cmdInput = document.getElementById("cmd-input");
  const cmdList = document.getElementById("cmd-list");
  const cmdEmpty = document.getElementById("cmd-empty");
  const cmdClose = document.getElementById("cmd-close");
  const cmdTrigger = document.getElementById("cmd-trigger");
  let cmdReturnFocus = null;
  let selectedIdx = 0;
  let filteredCmds = [];

  function getCommands() {
    return [
      { label: "Gå til Prosjekter", hint: "Utstilling", action: () => scrollToTarget("#prosjekter") },
      { label: "Gå til Managetic", hint: "Hovedcase", action: () => jumpToProjectIndex(0, "#managetic") },
      { label: "Gå til Vortex", hint: "Rust-språk", action: () => jumpToProjectIndex(1, "#vortex") },
      { label: "Gå til Zero IDE", hint: "Redigerer", action: () => jumpToProjectIndex(2, "#zero-ide") },
      { label: "Gå til gESP Zero", hint: "Maskinvare", action: () => jumpToProjectIndex(3, "#gesp-zero") },
      { label: "Gå til Blobdle", hint: "Spill", action: () => jumpToProjectIndex(4, "#blobdle") },
      {
        label: galleryMode === "focus" ? "Prosjektvisning: Slisse-oversikt" : "Prosjektvisning: Fokus-modus",
        hint: "Utstilling",
        action: () => setGalleryMode(galleryMode === "focus" ? "overview" : "focus")
      },
      { label: "Gå til Om meg", hint: "CV & tidslinje", action: () => scrollToTarget("#om-meg") },
      { label: "Gå til Bonus", hint: "Statistikker", action: () => scrollToTarget("#bonus") },
      { label: "Gå til Kontakt", hint: "contact@hoyem.dev", action: () => scrollToTarget("#kontakt") },
      { label: "Kopier e-post", hint: "contact@hoyem.dev", action: () => copyEmail() },
      { label: motionPaused ? "Skru på bevegelse" : "Skru av bevegelse", hint: "Tilpass", action: () => setMotionPaused(!motionPaused) },
      { label: soundEnabled ? "Skru av lyd" : "Skru på lyd", hint: "Taktil lyd", action: () => setSoundEnabled(!soundEnabled) },
      { label: "Pikselstørrelse: Glatt", hint: "Shader", action: () => setPixelSize(0) },
      { label: "Pikselstørrelse: 6 px", hint: "Shader", action: () => setPixelSize(6) },
      { label: "Pikselstørrelse: 8 px", hint: "Shader", action: () => setPixelSize(8) },
      { label: "Pikselstørrelse: 12 px", hint: "Shader", action: () => setPixelSize(12) }
    ];
  }

  function renderCmds(query) {
    if (!cmdList || !cmdEmpty) return;
    const q = (query || "").trim().toLowerCase();
    filteredCmds = getCommands().filter((c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
    selectedIdx = 0;
    cmdList.replaceChildren();
    if (!filteredCmds.length) {
      cmdEmpty.hidden = false;
      return;
    }
    cmdEmpty.hidden = true;
    filteredCmds.forEach((cmd, idx) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item" + (idx === selectedIdx ? " is-selected" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", idx === selectedIdx ? "true" : "false");

      const s1 = document.createElement("span");
      s1.textContent = cmd.label;
      const s2 = document.createElement("span");
      s2.className = "cmd-hint";
      s2.textContent = cmd.hint;
      btn.append(s1, s2);
      btn.addEventListener("click", () => {
        closePalette();
        cmd.action();
      });
      li.append(btn);
      cmdList.append(li);
    });
  }

  function highlightCmd() {
    if (!cmdList) return;
    cmdList.querySelectorAll(".cmd-item").forEach((el, idx) => {
      const active = idx === selectedIdx;
      el.classList.toggle("is-selected", active);
      el.setAttribute("aria-selected", active ? "true" : "false");
      if (active) el.scrollIntoView({ block: "nearest" });
    });
  }

  function openPalette(triggerEl) {
    if (!cmdDialog) return;
    cmdReturnFocus = triggerEl || document.activeElement;
    cmdDialog.hidden = false;
    document.body.classList.add("cmd-open");
    if (cursorEl) cursorEl.classList.remove("is-labeled");
    if (lenis) lenis.stop();
    playSound("tick");
    if (cmdInput) {
      cmdInput.value = "";
      renderCmds("");
      cmdInput.focus();
    }
  }

  function closePalette() {
    if (!cmdDialog || cmdDialog.hidden) return;
    cmdDialog.hidden = true;
    document.body.classList.remove("cmd-open");
    if (lenis && !motionPaused) lenis.start();
    if (cmdReturnFocus && typeof cmdReturnFocus.focus === "function") cmdReturnFocus.focus();
  }

  if (cmdTrigger) cmdTrigger.addEventListener("click", () => openPalette(cmdTrigger));
  document.querySelectorAll("[data-open-palette]").forEach((btn) => btn.addEventListener("click", () => openPalette(btn)));
  if (cmdClose) cmdClose.addEventListener("click", closePalette);
  document.querySelectorAll("[data-close-cmd]").forEach((el) => el.addEventListener("click", closePalette));

  if (cmdInput) {
    cmdInput.addEventListener("input", () => renderCmds(cmdInput.value));
    cmdInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && filteredCmds.length) {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % filteredCmds.length;
        highlightCmd();
      } else if (e.key === "ArrowUp" && filteredCmds.length) {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + filteredCmds.length) % filteredCmds.length;
        highlightCmd();
      } else if (e.key === "Enter" && filteredCmds[selectedIdx]) {
        e.preventDefault();
        const chosen = filteredCmds[selectedIdx];
        closePalette();
        chosen.action();
      }
    });
  }

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdDialog && cmdDialog.hidden) openPalette(document.activeElement);
      else closePalette();
    } else if (e.key === "Escape" && cmdDialog && !cmdDialog.hidden) {
      closePalette();
    }
  });
})();
