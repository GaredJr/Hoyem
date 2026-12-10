(() => {
  "use strict";

  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const searchParams = new URLSearchParams(window.location.search);
  const fastQuery = searchParams.has("fast");
  const isLocalEditHost = Boolean(window.__hoyemContent && window.__hoyemContent.isLocalEnv);
  const editQuery = Boolean(window.__hoyemContent && window.__hoyemContent.isEditMode);

  function getSiteContent() {
    return window.__hoyemContent ? window.__hoyemContent.get() : null;
  }

  const hasGsap = typeof window.gsap !== "undefined" && typeof window.ScrollTrigger !== "undefined";
  const hasLenis = typeof window.Lenis !== "undefined";

  if (hasGsap) {
    window.gsap.registerPlugin(window.ScrollTrigger);
    window.ScrollTrigger.config({ ignoreMobileResize: true });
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
  const drawerSoundBtn = document.getElementById("drawer-sound-btn");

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
    if (drawerSoundBtn) {
      drawerSoundBtn.textContent = on ? "Lyd: på" : "Lyd: av";
      drawerSoundBtn.classList.toggle("is-on", on);
    }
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
  let heroScrollProgress = 0;
  let smoothScrollP = 0;
  let heroImpulse = 10.0;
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
    uniform float u_scroll;
    uniform float u_impulse;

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
      float mx = (u_mouse.x - 0.5) * 2.2;
      float my = (u_mouse.y - 0.5) * 1.6;
      vec3 q = p;
      q.xz *= rot(u_time * 0.42 + mx + u_scroll * 1.15);
      q.yz *= rot(sin(u_time * 0.35) * 0.32 - my - u_scroll * 0.42);

      float pulseEnv = exp(-u_impulse * 2.8);
      float ripple = sin(length(q) * 14.0 - u_impulse * 13.0) * pulseEnv * 0.045;

      // Sculptural 3D Ø: electric cobalt torus + pearl-white diagonal slash
      float ring = sdTorus(q.xzy, vec2(0.84, 0.23)) + ripple;
      float slash = sdCapsule(q, vec3(-0.88, -0.88, 0.0), vec3(0.88, 0.88, 0.0), 0.165) + ripple * 0.7;
      vec2 res = sminMat(vec2(ring, 0.0), vec2(slash, 1.0), 0.14);

      // Orbiting chrome/cobalt/magenta spheres pushed by scroll and click impulse
      float t = u_time * 0.72;
      float orbitScale = 1.0 + u_scroll * 0.42 + pulseEnv * 0.34;
      vec3 s1p = vec3(cos(t) * 1.18, sin(t * 1.2) * 0.68, sin(t) * 0.92) * orbitScale;
      vec3 s2p = vec3(sin(t * 0.85 + 2.1) * 1.05, cos(t * 0.95) * 0.95, cos(t * 0.85) * 0.8) * orbitScale;
      vec3 s3p = vec3(cos(t * 1.1 + 4.2) * 0.86, sin(t * 0.7 + 1.0) * 1.08, -sin(t * 1.1) * 0.9) * orbitScale;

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

    vec3 envCol(vec3 r) {
      float sky = smoothstep(-0.2, 0.85, r.y);
      vec3 env = mix(vec3(0.025, 0.03, 0.065), vec3(0.10, 0.22, 0.72), sky);
      float box = smoothstep(0.62, 0.78, r.y) * smoothstep(0.65, 0.0, abs(r.x));
      env += vec3(0.88, 0.94, 1.0) * box * 0.95;
      env += vec3(1.0, 0.16, 0.44) * smoothstep(0.25, 0.9, -r.x * 0.7 - r.y * 0.4) * 0.42;
      env += vec3(0.16, 0.88, 1.0) * smoothstep(0.18, 0.85, r.x * 0.8 + r.y * 0.25) * 0.35;
      return env;
    }

    void main() {
      vec2 frag = gl_FragCoord.xy;
      if (u_px > 0.5) {
        frag = floor(frag / u_px) * u_px + u_px * 0.5;
      }
      vec2 uv = frag / u_res;
      float aspect = u_res.x / max(1.0, u_res.y);
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

      bool isLandscape = u_res.x > u_res.y;
      vec2 centerOffset = isLandscape ? vec2(0.36, 0.02) : vec2(0.0, -0.16);
      vec2 glowP = p - centerOffset;

      vec3 bgVoid = vec3(0.027, 0.031, 0.051);
      float shimmer = 0.88 + 0.12 * sin(u_time * 0.8 + glowP.x * 3.0 - glowP.y * 2.0);
      vec3 col = bgVoid + vec3(0.08, 0.17, 0.98) * exp(-length(glowP) * 2.0) * 0.46 * shimmer;
      col += vec3(0.14, 0.74, 1.0) * exp(-length(glowP - vec2(0.22, 0.22)) * 2.7) * 0.15;

      // Subtle impulse shockwave ring on click/tap
      float pulseEnv = exp(-u_impulse * 2.8);
      if (u_impulse < 1.5) {
        float ringGlow = exp(-abs(length(glowP) - u_impulse * 0.72) * 18.0) * pulseEnv * 0.38;
        col += vec3(0.22, 0.9, 1.0) * ringGlow;
      }

      float camZ = (isLandscape ? 5.15 : 5.75) - u_scroll * 0.95;
      vec3 ro = vec3(0.0, 0.0, camZ);
      vec3 rd = normalize(vec3(glowP, -1.78));

      float t = 0.0;
      float mat = 0.0;
      bool hit = false;
      for (int i = 0; i < 38; i++) {
        vec3 pos = ro + rd * t;
        vec2 h = mapScene(pos);
        if (h.x < 0.0028) {
          hit = true;
          mat = h.y;
          break;
        }
        t += h.x;
        if (t > 7.8) break;
      }

      if (hit) {
        vec3 pos = ro + rd * t;
        vec3 n = calcNormal(pos);
        vec3 refl = reflect(rd, n);

        vec3 cCobalt = vec3(0.07, 0.17, 1.0);
        vec3 cPearl = vec3(0.92, 0.94, 0.98);
        vec3 cObsidian = vec3(0.05, 0.06, 0.11);
        vec3 baseCol = mat < 1.0
          ? mix(cCobalt, cPearl, clamp(mat, 0.0, 1.0))
          : mix(cPearl, cObsidian, clamp(mat - 1.0, 0.0, 1.0));

        vec3 keyDir = normalize(vec3(0.65, 0.85, 0.7));
        vec3 rimDir = normalize(vec3(-0.85, -0.35, 0.45));
        float diff = max(dot(n, keyDir), 0.0);
        float ao = clamp(mapScene(pos + n * 0.16).x / 0.16, 0.25, 1.0);
        float ndv = max(dot(n, -rd), 0.0);
        float fresnel = pow(1.0 - ndv, 2.8);

        // Chromatic glass prism dispersion along grazing silhouettes
        vec3 prism = vec3(
          pow(1.0 - ndv, 2.4),
          pow(1.0 - ndv, 3.1),
          pow(1.0 - ndv, 3.9)
        );
        vec3 prismTint = prism * mix(vec3(0.28, 0.92, 1.0), vec3(1.0, 0.24, 0.62), clamp(n.x * 0.5 + 0.5, 0.0, 1.0));

        float specTight = pow(max(dot(n, normalize(keyDir - rd)), 0.0), 72.0);
        float specBroad = pow(max(dot(n, normalize(keyDir - rd)), 0.0), 16.0);
        float specRim = pow(max(dot(n, normalize(rimDir - rd)), 0.0), 24.0);

        vec3 irid = mix(vec3(0.22, 0.92, 1.0), vec3(0.88, 0.22, 0.65), clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 env = envCol(refl);
        float chromeWeight = mat >= 1.2 ? 0.55 : 0.26;

        col = baseCol * (0.14 + 0.78 * diff) * ao;
        col += env * (chromeWeight + 0.52 * fresnel) * ao;
        col += irid * fresnel * 0.42 + prismTint * 0.44;
        col += vec3(1.0, 0.18, 0.46) * specRim * 0.48;
        col += vec3(0.65, 0.85, 1.0) * specBroad * 0.22;
        col += vec3(1.0, 1.0, 1.0) * specTight * 1.15;
      }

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
        px: bgGl.getUniformLocation(bgProgram, "u_px"),
        scroll: bgGl.getUniformLocation(bgProgram, "u_scroll"),
        impulse: bgGl.getUniformLocation(bgProgram, "u_impulse")
      };
      resizeBgShader(true);
    } catch {
      bgGl = null;
    }
  }

  let lastBgW = 0;
  let lastBgH = 0;
  const heroSectionEl = document.getElementById("hero");

  function resizeBgShader(force = false) {
    if (!bgCanvas || !bgGl || !heroPortal) return;
    const rect = heroPortal.getBoundingClientRect();
    const scale = window.innerWidth <= 640 ? 0.42 : 0.56;
    const w = Math.max(160, Math.floor(rect.width * scale));
    const h = Math.max(160, Math.floor(rect.height * scale));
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
    smoothScrollP += (heroScrollProgress - smoothScrollP) * 0.12;
    bgGl.useProgram(bgProgram);
    bgGl.uniform2f(bgUniforms.res, bgCanvas.width, bgCanvas.height);
    bgGl.uniform1f(bgUniforms.time, shaderTime);
    bgGl.uniform2f(bgUniforms.mouse, smoothMX, 1.0 - smoothMY);
    const scale = window.innerWidth <= 640 ? 0.42 : 0.56;
    bgGl.uniform1f(bgUniforms.px, shaderPixelSize > 0 ? Math.max(2, shaderPixelSize * scale) : 0.0);
    if (bgUniforms.scroll) bgGl.uniform1f(bgUniforms.scroll, smoothScrollP);
    if (bgUniforms.impulse) bgGl.uniform1f(bgUniforms.impulse, heroImpulse);
    bgGl.drawArrays(bgGl.TRIANGLE_STRIP, 0, 4);
  }

  if (heroSectionEl && heroPortal) {
    heroSectionEl.addEventListener("pointermove", (e) => {
      const r = heroSectionEl.getBoundingClientRect();
      portalMX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      portalMY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    }, { passive: true });

    heroSectionEl.addEventListener("pointerdown", (e) => {
      if (motionPaused || reducedQuery.matches) return;
      if (e.target instanceof Element && e.target.closest("a, button")) return;
      heroImpulse = 0.0;
      playSound("pop");
    });

    heroSectionEl.addEventListener("pointerleave", () => {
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
    if (!curtain || fastQuery || editQuery || reducedQuery.matches || !hasGsap) {
      revealHeroImmediate();
      return;
    }

    const ring = curtain.querySelector(".glyph-ring");
    const slash = curtain.querySelector(".glyph-slash");
    const eyebrow = document.querySelector(".hero-eyebrow");
    const stickerInit = document.getElementById("sticker-btn");
    const bottomBar = document.querySelector(".hero-bottom-bar");
    const counter = { v: 0 };

    window.gsap.set(heroWords, { yPercent: 112, rotateX: -24, opacity: 0 });
    if (eyebrow) window.gsap.set(eyebrow, { y: -12, opacity: 0 });
    if (stickerInit) window.gsap.set(stickerInit, { scale: 0.78, opacity: 0 });
    if (bottomBar) window.gsap.set(bottomBar, { y: 18, opacity: 0 });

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

    if (eyebrow) {
      tl.to(eyebrow, { y: 0, opacity: 1, duration: 0.52, ease: "power3.out" }, 0.66);
    }

    tl.to(heroWords, {
      yPercent: 0,
      rotateX: 0,
      opacity: 1,
      duration: 0.72,
      stagger: 0.065,
      ease: "power3.out"
    }, 0.68);

    if (stickerInit) {
      tl.to(stickerInit, { scale: 1, opacity: 1, duration: 0.55, ease: "back.out(1.7)" }, 0.82);
    }
    if (bottomBar) {
      tl.to(bottomBar, { y: 0, opacity: 1, duration: 0.56, ease: "power3.out" }, 0.86);
    }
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
    window.__lenis = lenis;
    lenis.on("scroll", (e) => {
      scrollVelocity = e.velocity || 0;
      updateAdaptiveMast();
      if (hasGsap) window.ScrollTrigger.update();
    });
  }

  function scrollToTarget(target, duration = 0.75) {
    let offset = 0;
    const el = typeof target === "string"
      ? document.querySelector(target)
      : (target instanceof Element ? target : null);
    if (el && el.id !== "top") {
      const mastH = mastEl ? mastEl.offsetHeight : 60;
      if (window.innerWidth <= 960 && el.classList.contains("slide")) {
        const hudEl = document.querySelector(".gallery-hud");
        const hudH = hudEl ? hudEl.offsetHeight : 80;
        offset = -(mastH + hudH - 2);
      } else if (el.id === "om-meg" || el.id === "mer-om-meg") {
        offset = -mastH;
      }
    }

    if (lenis && !motionPaused) {
      lenis.scrollTo(target, { duration, offset });
    } else if (typeof target === "number") {
      window.scrollTo({ top: target, behavior: motionPaused ? "auto" : "smooth" });
    } else if (el) {
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
      window.scrollTo({ top, behavior: motionPaused ? "auto" : "smooth" });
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

  function getStickerBounds() {
    if (window.innerWidth <= 640) {
      return { minX: -28, maxX: Math.max(80, window.innerWidth - 250), minY: -70, maxY: 90 };
    }
    return { minX: -220, maxX: 180, minY: -90, maxY: 140 };
  }

  function applyStickerTransform() {
    if (!sticker) return;
    sticker.style.transform = `translate3d(${stickerPhys.x.toFixed(1)}px, ${stickerPhys.y.toFixed(1)}px, 0) rotate(${stickerPhys.rot.toFixed(1)}deg)`;
  }

  if (sticker && titleStage) {
    sticker.addEventListener("pointerdown", (e) => {
      if (motionPaused || document.body.classList.contains("is-editing")) return;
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
      const b = getStickerBounds();
      const dx = e.clientX - stickerPhys.startPX;
      const dy = e.clientY - stickerPhys.startPY;
      stickerPhys.moved = Math.max(stickerPhys.moved, Math.hypot(dx, dy));
      stickerPhys.vx = (e.clientX - stickerPhys.lastPX) * 0.65;
      stickerPhys.vy = (e.clientY - stickerPhys.lastPY) * 0.65;
      stickerPhys.lastPX = e.clientX;
      stickerPhys.lastPY = e.clientY;

      stickerPhys.x = Math.max(b.minX, Math.min(b.maxX, stickerPhys.startX + dx));
      stickerPhys.y = Math.max(b.minY, Math.min(b.maxY, stickerPhys.startY + dy));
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
    const b = getStickerBounds();
    if (Math.abs(stickerPhys.vx) > 0.08 || Math.abs(stickerPhys.vy) > 0.08) {
      stickerPhys.x += stickerPhys.vx;
      stickerPhys.y += stickerPhys.vy;
      stickerPhys.vx *= 0.91;
      stickerPhys.vy *= 0.91;

      if (stickerPhys.x < b.minX || stickerPhys.x > b.maxX) {
        stickerPhys.x = Math.max(b.minX, Math.min(b.maxX, stickerPhys.x));
        stickerPhys.vx *= -0.6;
        playSound("pop");
      }
      if (stickerPhys.y < b.minY || stickerPhys.y > b.maxY) {
        stickerPhys.y = Math.max(b.minY, Math.min(b.maxY, stickerPhys.y));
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
  const galleryPrevBtn = document.getElementById("gallery-prev");
  const galleryNextBtn = document.getElementById("gallery-next");

  const PROJECT_META = [
    { key: "managetic", name: "Managetic", spot: "rgba(68, 92, 255, 0.28)" },
    { key: "vortex",    name: "Vortex",    spot: "rgba(255, 118, 42, 0.24)" },
    { key: "zero",      name: "Zero IDE",  spot: "rgba(217, 161, 102, 0.24)" },
    { key: "gesp",      name: "gESP Zero", spot: "rgba(56, 242, 255, 0.24)" },
    { key: "blobdle",   name: "Blobdle",   spot: "rgba(210, 72, 255, 0.28)" }
  ];

  function syncProjectMetaNames(cfg) {
    const projects = (cfg && cfg.projects) || (getSiteContent() && getSiteContent().projects);
    if (!projects) return;
    PROJECT_META.forEach((meta) => {
      if (projects[meta.key] && projects[meta.key].title) {
        meta.name = projects[meta.key].title;
      }
    });
    if (galleryActiveNameEl && PROJECT_META[currentSlideIdx]) {
      galleryActiveNameEl.textContent = PROJECT_META[currentSlideIdx].name;
    }
  }
  syncProjectMetaNames();
  window.addEventListener("hoyem:content-updated", (e) => syncProjectMetaNames(e.detail));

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

  const spotState = { r: 68, g: 92, b: 255, a: 0.28 };
  let lastSpotTargetKey = "";

  function hslaToRgba(h, s, l, a) {
    const hue = (((h % 360) + 360) % 360) / 360;
    const sat = Math.max(0, Math.min(1, s / 100));
    const lig = Math.max(0, Math.min(1, l / 100));
    if (sat === 0) {
      const g = Math.round(lig * 255);
      return [g, g, g, a];
    }
    const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
    const p = 2 * lig - q;
    const hue2rgb = (t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(hue + 1 / 3) * 255),
      Math.round(hue2rgb(hue) * 255),
      Math.round(hue2rgb(hue - 1 / 3) * 255),
      a
    ];
  }

  function parseColorToRgba(color) {
    if (Array.isArray(color)) return color;
    const str = String(color || "").trim();
    const rgbMatch = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (rgbMatch) {
      return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]), rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1];
    }
    const hslMatch = str.match(/hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (hslMatch) {
      return hslaToRgba(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]), hslMatch[4] !== undefined ? Number(hslMatch[4]) : 1);
    }
    return [68, 92, 255, 0.28];
  }

  function applySpotColor() {
    if (!galleryEl) return;
    const r = Math.round(spotState.r);
    const g = Math.round(spotState.g);
    const b = Math.round(spotState.b);
    const a = Math.max(0, Math.min(1, spotState.a));
    galleryEl.style.setProperty("--spot-color", `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`);
    galleryEl.style.setProperty("--spot-ambient", `rgba(${r}, ${g}, ${b}, ${(a * 0.24).toFixed(3)})`);
  }
  applySpotColor();

  function setGallerySpotlight(colorOrRgba, duration = 0.72) {
    if (!galleryEl || !colorOrRgba) return;
    const rgba = parseColorToRgba(colorOrRgba);
    const r = Number.isFinite(rgba[0]) ? rgba[0] : 68;
    const g = Number.isFinite(rgba[1]) ? rgba[1] : 92;
    const b = Number.isFinite(rgba[2]) ? rgba[2] : 255;
    const a = Number.isFinite(rgba[3]) ? rgba[3] : 0.28;
    const key = `${r.toFixed(1)},${g.toFixed(1)},${b.toFixed(1)},${a.toFixed(3)}`;
    if (key === lastSpotTargetKey) return;
    lastSpotTargetKey = key;

    if (!hasGsap || motionPaused || reducedQuery.matches || duration <= 0) {
      spotState.r = r;
      spotState.g = g;
      spotState.b = b;
      spotState.a = a;
      applySpotColor();
      return;
    }

    window.gsap.to(spotState, {
      r, g, b, a,
      duration,
      ease: "power2.out",
      overwrite: "auto",
      onUpdate: applySpotColor
    });
  }

  function getBlendedSpotlightAt(progress) {
    const count = PROJECT_META.length;
    if (!count) return [68, 92, 255, 0.28];
    const t = Math.max(0, Math.min(1, progress)) * (count - 1);
    const i0 = Math.floor(t);
    const i1 = Math.min(count - 1, i0 + 1);
    const frac = t - i0;
    const s = frac * frac * (3 - 2 * frac);
    const c0 = parseColorToRgba(PROJECT_META[i0].spot);
    const c1 = parseColorToRgba(PROJECT_META[i1].spot);
    return [
      c0[0] + (c1[0] - c0[0]) * s,
      c0[1] + (c1[1] - c0[1]) * s,
      c0[2] + (c1[2] - c0[2]) * s,
      c0[3] + (c1[3] - c0[3]) * s
    ];
  }

  function setGalleryUI(idx, progress, opts = {}) {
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
    if (opts.continuous) {
      setGallerySpotlight(getBlendedSpotlightAt(clampedP), 0.26);
    } else if (PROJECT_META[clampedIdx]) {
      setGallerySpotlight(PROJECT_META[clampedIdx].spot, 0.75);
    }
    slides.forEach((s, i) => s.classList.toggle("is-current", i === clampedIdx));
    if (galleryPrevBtn) galleryPrevBtn.disabled = clampedIdx === 0;
    if (galleryNextBtn) galleryNextBtn.disabled = clampedIdx === slides.length - 1;
  }

  if (galleryPrevBtn) {
    galleryPrevBtn.addEventListener("click", () => jumpToProjectIndex(currentSlideIdx - 1));
  }
  if (galleryNextBtn) {
    galleryNextBtn.addEventListener("click", () => jumpToProjectIndex(currentSlideIdx + 1));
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
      setGalleryUI(idx, ratio, { continuous: true });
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
      if (hasGsap && !motionPaused && !reducedQuery.matches) {
        window.gsap.fromTo(slitPanels,
          { clipPath: "inset(100% 0% 0% 0% round 26px)", y: 34, opacity: 0 },
          {
            clipPath: "inset(0% 0% 0% 0% round 26px)",
            y: 0,
            opacity: 1,
            duration: 0.62,
            stagger: 0.055,
            ease: "power3.out",
            clearProps: "clipPath,transform"
          }
        );
      } else {
        slitPanels.forEach((p) => { p.style.opacity = "1"; p.style.clipPath = ""; });
      }
    } else {
      const finishReturn = () => {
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
      };

      if (hasGsap && !motionPaused && !reducedQuery.matches && !slitArchiveEl.hidden) {
        window.gsap.to(slitPanels, {
          opacity: 0,
          y: 16,
          duration: 0.2,
          stagger: 0.02,
          ease: "power2.in",
          onComplete: () => {
            slitPanels.forEach((p) => { p.style.opacity = ""; p.style.transform = ""; });
            finishReturn();
          }
        });
      } else {
        finishReturn();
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
  const cursorDot = document.getElementById("cursor-dot");
  const cursorRing = document.getElementById("cursor-ring");
  const cursorPill = document.getElementById("cursor-pill");
  const scrollProgressFill = document.getElementById("scroll-progress-fill");
  const mastNavIndicator = document.getElementById("mast-nav-indicator");
  const heroScrollCue = document.getElementById("hero-scroll-cue");
  const chapterRailEl = document.getElementById("chapter-rail");
  const railItems = Array.from(document.querySelectorAll("#chapter-rail .rail-item"));
  const mastNavLinks = Array.from(document.querySelectorAll(".mast-nav a"));
  const drawerNavLinks = Array.from(document.querySelectorAll(".mobile-drawer-nav a[data-drawer-nav]"));
  const statSceneEls = Array.from(document.querySelectorAll(".stat-scene"));
  const surfaceSections = [
    { el: document.getElementById("hero"), surface: "dark", nav: null },
    { el: document.getElementById("fakta"), surface: "dark", nav: null },
    { el: document.getElementById("prosjekter"), surface: "dark", nav: "prosjekter" },
    { el: document.getElementById("om-meg"), surface: "light", nav: "om-meg" },
    { el: document.getElementById("mer-om-meg"), surface: "light", nav: "om-meg" },
    { el: document.querySelector(".checkpoint"), surface: "dark", nav: "bonus" },
    ...statSceneEls.map((el) => ({ el, surface: el.dataset.surface || "dark", nav: "bonus" })),
    { el: document.querySelector(".toybox-section"), surface: "dark", nav: "bonus" },
    { el: document.getElementById("kontakt"), surface: "cobalt", nav: "kontakt" }
  ].filter((s) => s.el);

  function updateAdaptiveMast() {
    const probeMastY = 72;
    const probeRailY = Math.round(window.innerHeight * 0.48);
    let mastSurface = "dark";
    let railSurface = "dark";
    let activeNav = null;

    // Traverse in reverse DOM order so sticky stacked scenes on top win automatically
    for (let i = surfaceSections.length - 1; i >= 0; i--) {
      const { el, surface } = surfaceSections[i];
      const r = el.getBoundingClientRect();
      if (r.top <= probeMastY && r.bottom > probeMastY) {
        mastSurface = surface;
        break;
      }
    }

    for (let i = surfaceSections.length - 1; i >= 0; i--) {
      const { el, surface, nav } = surfaceSections[i];
      const r = el.getBoundingClientRect();
      if (r.top <= probeRailY && r.bottom > probeRailY) {
        railSurface = surface;
        activeNav = nav;
        break;
      }
    }

    if (mastEl && mastEl.dataset.surface !== mastSurface) {
      mastEl.dataset.surface = mastSurface;
    }
    if (chapterRailEl && chapterRailEl.dataset.surface !== railSurface) {
      chapterRailEl.dataset.surface = railSurface;
    }
    const railTarget = activeNav || "top";
    railItems.forEach((item) => {
      item.classList.toggle("is-active", item.dataset.railNav === railTarget);
    });
    mastNavLinks.forEach((a) => {
      a.classList.toggle("is-active", a.dataset.nav === activeNav);
    });
    drawerNavLinks.forEach((a) => {
      a.classList.toggle("is-active", a.dataset.drawerNav === activeNav);
    });
    if (mastNavIndicator) {
      const activeLink = mastNavLinks.find((a) => a.dataset.nav === activeNav);
      if (activeLink && activeLink.offsetWidth > 0) {
        mastNavIndicator.style.width = `${activeLink.offsetWidth}px`;
        mastNavIndicator.style.transform = `translate3d(${activeLink.offsetLeft}px, 0, 0)`;
        mastNavIndicator.classList.add("is-visible");
      } else {
        mastNavIndicator.classList.remove("is-visible");
      }
    }
    if (heroScrollCue) {
      heroScrollCue.classList.toggle("is-hidden", window.scrollY > 36);
    }
    if (scrollProgressFill) {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      scrollProgressFill.style.transform = `scaleX(${pct.toFixed(4)})`;
    }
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

      // Scrubbed word-by-word reading reveal in light #om-meg (per paragraph for tall mobile viewports)
      const wordScrubBlocks = document.querySelectorAll("[data-word-scrub]");
      wordScrubBlocks.forEach((p) => {
        const text = (p.textContent || "").trim();
        if (!text) return;
        const words = text.split(/\s+/);
        p.replaceChildren();
        const blockWords = [];
        words.forEach((w, idx) => {
          const span = document.createElement("span");
          span.className = "scrub-word";
          span.textContent = w;
          span.style.opacity = "0.24";
          p.append(span);
          if (idx < words.length - 1) p.append(" ");
          blockWords.push(span);
        });
        if (blockWords.length) {
          window.gsap.to(blockWords, {
            opacity: 1,
            stagger: 0.04,
            ease: "none",
            scrollTrigger: {
              trigger: p,
              start: "top 92%",
              end: "bottom 72%",
              scrub: 0.45
            }
          });
        }
      });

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

      // Scrubbed reading rail + active chapter tracking + staggered reveal in #mer-om-meg
      const moreProgressFill = document.getElementById("more-progress-fill");
      const moreBlocks = Array.from(document.querySelectorAll(".more-about-block"));
      const moreActiveNumEl = document.getElementById("more-active-num");
      const moreActiveTitleEl = document.getElementById("more-active-title");

      function setActiveMoreChapter(idx) {
        const clamped = Math.max(0, Math.min(moreBlocks.length - 1, idx));
        moreBlocks.forEach((b, i) => b.classList.toggle("is-active", i === clamped));
        if (moreActiveNumEl && moreBlocks.length) {
          moreActiveNumEl.textContent = `0${clamped + 1} / 0${moreBlocks.length}`;
        }
        if (moreActiveTitleEl && moreBlocks[clamped]) {
          const h3 = moreBlocks[clamped].querySelector("h3");
          if (h3) moreActiveTitleEl.textContent = h3.textContent || "";
        }
      }
      window.__setActiveMoreChapter = setActiveMoreChapter;

      if (moreProgressFill) {
        window.gsap.to(moreProgressFill, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: "#mer-om-meg",
            start: "top 75%",
            end: "bottom 65%",
            scrub: 0.4
          }
        });
      }

      if (moreBlocks.length) {
        if (!editQuery) {
          window.gsap.fromTo(moreBlocks, { y: 26, opacity: 0 }, {
            y: 0,
            opacity: 1,
            duration: 0.65,
            stagger: 0.1,
            ease: "power3.out",
            scrollTrigger: {
              trigger: "#mer-om-meg",
              start: "top 80%",
              once: true
            }
          });
        }
        moreBlocks.forEach((block, idx) => {
          window.ScrollTrigger.create({
            trigger: block,
            start: "top 58%",
            end: "bottom 42%",
            onEnter: () => setActiveMoreChapter(idx),
            onEnterBack: () => setActiveMoreChapter(idx)
          });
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

      // Checkpoint diagonal stripe hairlines scrub
      const stripeTop = document.querySelector(".checkpoint-stripe-top");
      const stripeBot = document.querySelector(".checkpoint-stripe-bot");
      if (stripeTop) {
        window.gsap.fromTo(stripeTop, { xPercent: 0 }, {
          xPercent: -14,
          ease: "none",
          scrollTrigger: { trigger: ".checkpoint", start: "top bottom", end: "bottom top", scrub: 0.45 }
        });
      }
      if (stripeBot) {
        window.gsap.fromTo(stripeBot, { xPercent: -14 }, {
          xPercent: 0,
          ease: "none",
          scrollTrigger: { trigger: ".checkpoint", start: "top bottom", end: "bottom top", scrub: 0.45 }
        });
      }

      // Hero scroll-directed cinema push + 3D u_scroll + spatial row parting
      if (heroSectionEl) {
        window.ScrollTrigger.create({
          trigger: heroSectionEl,
          start: "top top",
          end: "bottom top",
          scrub: true,
          onUpdate: (self) => {
            heroScrollProgress = self.progress;
          }
        });
      }
      if (heroPortal) {
        window.gsap.to(heroPortal, {
          y: -48,
          scale: 1.06,
          ease: "none",
          scrollTrigger: {
            trigger: "#hero",
            start: "top top",
            end: "bottom top",
            scrub: 0.5
          }
        });
      }
      const heroRow1 = document.querySelector(".hero-headline .h-row:first-child");
      const heroRow2 = document.querySelector(".hero-headline .h-row-mid");
      const heroRow3 = document.querySelector(".hero-headline .h-row-bot");
      if (heroRow1) {
        window.gsap.to(heroRow1, {
          x: -36,
          ease: "none",
          scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: 0.5 }
        });
      }
      if (heroRow2) {
        window.gsap.to(heroRow2, {
          x: 42,
          ease: "none",
          scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: 0.5 }
        });
      }
      if (heroRow3) {
        window.gsap.to(heroRow3, {
          y: -18,
          ease: "none",
          scrollTrigger: { trigger: "#hero", start: "top top", end: "bottom top", scrub: 0.5 }
        });
      }

      // Hurtigfakta staggered architectural reveal
      const factItems = document.querySelectorAll(".facts-band .fact-item");
      if (factItems.length) {
        window.gsap.fromTo(factItems, { y: 34, opacity: 0 }, {
          y: 0,
          opacity: 1,
          duration: 0.72,
          stagger: 0.1,
          ease: "power3.out",
          scrollTrigger: {
            trigger: "#fakta",
            start: "top 86%",
            once: true
          }
        });
      }

      // Toybox expanding cinema frame (Lusion-inspired aperture expansion)
      const toyFrame = document.querySelector(".toybox-frame");
      if (toyFrame) {
        window.gsap.fromTo(toyFrame,
          { scale: 0.94, borderRadius: "38px" },
          {
            scale: 1,
            borderRadius: "22px",
            ease: "none",
            scrollTrigger: {
              trigger: toyFrame,
              start: "top 88%",
              end: "top 34%",
              scrub: 0.5
            }
          }
        );
      }

      // Monumental hollow Ø watermark slow orbit in Contact
      const contactWatermark = document.getElementById("contact-watermark");
      if (contactWatermark) {
        window.gsap.fromTo(contactWatermark, { rotate: -6, y: 24 }, {
          rotate: 22,
          y: -28,
          ease: "none",
          scrollTrigger: {
            trigger: "#kontakt",
            start: "top bottom",
            end: "bottom bottom",
            scrub: 0.6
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

      // 5 Fullscreen Cinematic Stat Scenes: sticky typography parallax, physical deck recession, ghost echoes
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
        if (nextScene) {
          window.gsap.fromTo(scene,
            { scale: 1, borderRadius: "0px", filter: "brightness(1)" },
            {
              scale: 0.93,
              borderRadius: "28px",
              filter: "brightness(0.56)",
              ease: "none",
              scrollTrigger: {
                trigger: nextScene,
                start: "top 68%",
                end: "top top",
                scrub: 0.45
              }
            }
          );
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
      const gridFloor = document.getElementById("gallery-grid-floor");
      if (!track || !galleryEl || slides.length < 2) return;

      const getDist = () => Math.max(0, track.scrollWidth - window.innerWidth);

      horizontalTween = window.gsap.to(track, {
        x: () => -getDist(),
        ease: "none",
        scrollTrigger: {
          trigger: galleryEl,
          pin: true,
          refreshPriority: 1,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          end: () => "+=" + getDist(),
          onUpdate: (self) => {
            if (galleryMode !== "focus") return;
            const p = self.progress;
            const idx = Math.min(slides.length - 1, Math.round(p * (slides.length - 1)));
            setGalleryUI(idx, p, { continuous: true });

            if (gridFloor) {
              gridFloor.style.backgroundPosition = `${(-p * 420).toFixed(1)}px 0px`;
            }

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

      // Slides 02..05 clip-path, copy counter-parallax & ghost-number parallax off containerAnimation
      slides.slice(1).forEach((slide) => {
        const ghost = slide.querySelector(".slide-ghost-num");
        const copy = slide.querySelector(".slide-copy");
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
        if (copy) {
          window.gsap.fromTo(copy, { x: 34 }, {
            x: -34,
            ease: "none",
            scrollTrigger: {
              trigger: slide,
              containerAnimation: horizontalTween,
              start: "left right",
              end: "right left",
              scrub: 0.35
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

    // Mobile continuous vertical spotlight & ruler sync on ≤ 960px
    mm.add("(max-width: 960px)", () => {
      const track = document.getElementById("gallery-track");
      if (!track || !slides.length) return;
      const syncMobileGallery = () => {
        if (galleryMode !== "focus") return;
        const viewCenter = window.innerHeight * 0.48;
        const centers = slides.map((s) => {
          const r = s.getBoundingClientRect();
          return r.top + r.height * 0.5;
        });
        let p = 0;
        if (centers.length > 1) {
          if (viewCenter <= centers[0]) {
            p = 0;
          } else if (viewCenter >= centers[centers.length - 1]) {
            p = 1;
          } else {
            for (let i = 0; i < centers.length - 1; i++) {
              if (viewCenter >= centers[i] && viewCenter <= centers[i + 1]) {
                const span = Math.max(1, centers[i + 1] - centers[i]);
                const frac = (viewCenter - centers[i]) / span;
                p = (i + frac) / (centers.length - 1);
                break;
              }
            }
          }
        }
        const idx = Math.max(0, Math.min(slides.length - 1, Math.round(p * (slides.length - 1))));
        setGalleryUI(idx, p, { continuous: true });
      };
      window.ScrollTrigger.create({
        trigger: track,
        start: "top 65%",
        end: "bottom 35%",
        scrub: true,
        onUpdate: syncMobileGallery
      });
      syncMobileGallery();
    });

    window.ScrollTrigger.sort();
    window.ScrollTrigger.refresh();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        window.ScrollTrigger.sort();
        window.ScrollTrigger.refresh();
        const activeZero = zeroThemeBtns.find((b) => b.classList.contains("is-active"));
        if (activeZero) positionZeroThumb(activeZero);
        const activeToy = toyModeBtns.find((b) => b.classList.contains("is-active"));
        if (activeToy) positionToyThumb(activeToy);
      });
    }
  }
  initScrollChoreography();

  /* --------------------------------------------------------------------------
     8. Project Interactions: Managetic sheen, Vortex live tokens, Zero IDE, gESP, Blobdle
     -------------------------------------------------------------------------- */
  // 01: Managetic pointer-tracked glass reflection + Interactive Feature Spotlight Tour
  const phoneAperture = document.querySelector(".phone-aperture");
  const manageticTagBtns = Array.from(document.querySelectorAll(".m-tag-btn"));
  if (phoneAperture && finePointer.matches) {
    phoneAperture.addEventListener("pointermove", (e) => {
      const r = phoneAperture.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      phoneAperture.style.setProperty("--spec-x", `${x.toFixed(1)}%`);
      phoneAperture.style.setProperty("--spec-y", `${y.toFixed(1)}%`);
    }, { passive: true });
  }
  manageticTagBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.mfocus || "";
      const next = phoneAperture && phoneAperture.getAttribute("data-focus") === target ? "" : target;
      if (phoneAperture) {
        if (next) phoneAperture.setAttribute("data-focus", next);
        else phoneAperture.removeAttribute("data-focus");
      }
      manageticTagBtns.forEach((b) => {
        const active = b.dataset.mfocus === next;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      playSound("tick");
    });
  });

  // 02: Vortex live interactive literals, operators & Run button
  const vxA = document.getElementById("vx-a");
  const vxOp1 = document.getElementById("vx-op1");
  const vxB = document.getElementById("vx-b");
  const vxOp2 = document.getElementById("vx-op2");
  const vxC = document.getElementById("vx-c");
  const vxName = document.getElementById("vx-name");
  const runVxBtn = document.getElementById("run-vx");
  const vxResult = document.getElementById("vx-result");
  const vxPipelineStages = Array.from(document.querySelectorAll("#vx-pipeline .vx-stage"));

  const vxCycles = {
    a: [10, 42, 7, 100],
    b: [20, 15, 8, 30],
    c: [3, 2, 4, 5],
    op1: ["+", "-"],
    op2: ["*", "+"],
    name: ["Vortex", "Rust", "Oslo", "hoyem.dev"]
  };
  const vxState = { a: 0, op1: 0, b: 0, op2: 0, c: 0, name: 0 };
  let vxTimers = [];

  function flashVortexPipeline(doneCb) {
    vxTimers.forEach((id) => window.clearTimeout(id));
    vxTimers = [];
    if (!vxPipelineStages.length || motionPaused || reducedQuery.matches) {
      vxPipelineStages.forEach((s) => s.classList.add("is-lit"));
      doneCb();
      return;
    }
    vxPipelineStages.forEach((s) => s.classList.remove("is-lit"));
    vxPipelineStages.forEach((stage, i) => {
      vxTimers.push(window.setTimeout(() => {
        stage.classList.add("is-lit");
      }, i * 65));
    });
    vxTimers.push(window.setTimeout(doneCb, vxPipelineStages.length * 65 + 20));
  }

  function evalVortex(animate = true) {
    if (!vxResult) return;
    const printResult = () => {
      const a = vxCycles.a[vxState.a];
      const b = vxCycles.b[vxState.b];
      const c = vxCycles.c[vxState.c];
      const op1 = vxCycles.op1[vxState.op1];
      const op2 = vxCycles.op2[vxState.op2];
      const nm = vxCycles.name[vxState.name];
      const right = op2 === "*" ? b * c : b + c;
      const sum = op1 === "+" ? a + right : a - right;
      const expr = op2 === "*" ? `${a} ${op1} (${b} * ${c})` : `${a} ${op1} ${b} + ${c}`;
      vxResult.textContent = `${sum}  // ${expr}\n${nm}`;
      playSound("confirm");
      if (animate && !motionPaused && !reducedQuery.matches && vxResult.animate) {
        vxResult.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 200 });
      }
    };
    flashVortexPipeline(printResult);
  }

  if (runVxBtn) runVxBtn.addEventListener("click", () => evalVortex(true));
  if (vxA) vxA.addEventListener("click", () => {
    vxState.a = (vxState.a + 1) % vxCycles.a.length;
    vxA.textContent = String(vxCycles.a[vxState.a]);
    evalVortex(true);
  });
  if (vxOp1) vxOp1.addEventListener("click", () => {
    vxState.op1 = (vxState.op1 + 1) % vxCycles.op1.length;
    vxOp1.textContent = vxCycles.op1[vxState.op1];
    evalVortex(true);
  });
  if (vxB) vxB.addEventListener("click", () => {
    vxState.b = (vxState.b + 1) % vxCycles.b.length;
    vxB.textContent = String(vxCycles.b[vxState.b]);
    evalVortex(true);
  });
  if (vxOp2) vxOp2.addEventListener("click", () => {
    vxState.op2 = (vxState.op2 + 1) % vxCycles.op2.length;
    vxOp2.textContent = vxCycles.op2[vxState.op2];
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

  // Zero IDE Lightbox Inspector
  const lightboxEl = document.getElementById("media-lightbox");
  const lightboxCloseBtn = document.getElementById("lightbox-close");
  const zeroZoomBtn = document.getElementById("zero-zoom-btn");
  let lightboxReturnFocus = null;

  function openLightbox(triggerEl) {
    if (!lightboxEl) return;
    lightboxReturnFocus = triggerEl || document.activeElement;
    lightboxEl.hidden = false;
    document.body.classList.add("cmd-open");
    if (lenis) lenis.stop();
    playSound("tick");
    if (hasGsap && !motionPaused && !reducedQuery.matches) {
      const panel = lightboxEl.querySelector(".lightbox-panel");
      if (panel) window.gsap.fromTo(panel, { scale: 0.94, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" });
    }
    if (lightboxCloseBtn) lightboxCloseBtn.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (!lightboxEl || lightboxEl.hidden) return;
    lightboxEl.hidden = true;
    document.body.classList.remove("cmd-open");
    if (lenis && !motionPaused) lenis.start();
    if (lightboxReturnFocus && typeof lightboxReturnFocus.focus === "function") lightboxReturnFocus.focus({ preventScroll: true });
  }

  if (zeroZoomBtn) zeroZoomBtn.addEventListener("click", () => openLightbox(zeroZoomBtn));
  if (lightboxCloseBtn) lightboxCloseBtn.addEventListener("click", closeLightbox);
  document.querySelectorAll("[data-close-lightbox]").forEach((el) => el.addEventListener("click", closeLightbox));

  // 03: Zero IDE theme switcher synced to exhibition spotlight & swatches
  const zeroThemeMap = {
    ember:  { accent: "#d9a166", badge: "EMBER",  spot: "rgba(217, 161, 102, 0.28)" },
    ink:    { accent: "#8ea0d6", badge: "INK",    spot: "rgba(116, 138, 224, 0.28)" },
    marine: { accent: "#45dce8", badge: "MARINE", spot: "rgba(69, 220, 232, 0.28)" },
    paper:  { accent: "#ece3cf", badge: "PAPER",  spot: "rgba(236, 227, 207, 0.24)" }
  };
  const zeroChassis = document.getElementById("zero-chassis");
  const zeroThemeChip = document.getElementById("zero-theme-chip");
  const zeroThemeThumb = document.getElementById("zero-theme-thumb");
  const zeroThemeBtns = Array.from(document.querySelectorAll(".zero-theme-btn"));
  const zeroAperture = document.getElementById("zero-aperture");

  if (zeroAperture) {
    zeroAperture.addEventListener("click", (e) => {
      if (document.body.classList.contains("is-editing")) return;
      if (e.target instanceof Element && e.target.closest("#zero-zoom-btn")) return;
      openLightbox(zeroZoomBtn || zeroAperture);
    });
  }

  function positionZeroThumb(activeBtn) {
    if (!zeroThemeThumb || !activeBtn || !activeBtn.offsetWidth) return;
    zeroThemeThumb.style.width = `${activeBtn.offsetWidth}px`;
    zeroThemeThumb.style.transform = `translate3d(${Math.max(0, activeBtn.offsetLeft - 3)}px, 0, 0)`;
  }

  zeroThemeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.ztheme || "ember";
      const cfg = zeroThemeMap[key];
      if (!cfg) return;
      zeroThemeBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      positionZeroThumb(btn);
      if (zeroChassis) zeroChassis.style.setProperty("--zero-accent", cfg.accent);
      if (zeroThemeChip) zeroThemeChip.textContent = cfg.badge;
      PROJECT_META[2].spot = cfg.spot;
      setGallerySpotlight(cfg.spot, 0.65);
      playSound("tick");
    });
  });

  if (zeroAperture && finePointer.matches) {
    zeroAperture.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = zeroAperture.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
      zeroAperture.style.setProperty("--zpx", `${x.toFixed(1)}%`);
      zeroAperture.style.setProperty("--zpy", `${y.toFixed(1)}%`);
    }, { passive: true });
  }
  window.addEventListener("resize", () => {
    const active = zeroThemeBtns.find((b) => b.classList.contains("is-active"));
    if (active) positionZeroThumb(active);
  }, { passive: true });
  if (zeroThemeBtns[0]) positionZeroThumb(zeroThemeBtns[0]);

  // 04: gESP Zero live OLED oscilloscope with interactive inspection crosshair (pauses when offscreen)
  const oledChannels = {
    cpu: { text: "CPU 38 %", unit: "%", maxVal: 100, fill: 0.38, freq: 2.2, amp: 12, base: 0.56 },
    gpu: { text: "GPU 42 %", unit: "%", maxVal: 100, fill: 0.42, freq: 3.6, amp: 15, base: 0.48 },
    ram: { text: "RAM 8,8 / 32 GB", unit: "GB", maxVal: 32, fill: 0.275, freq: 0.9, amp: 4, base: 0.66 }
  };
  let activeOledChannel = "cpu";
  let oledVisible = false;
  let oledHoverX = null;
  const oledReadout = document.getElementById("oled-readout");
  const oledMeterFill = document.getElementById("oled-meter-fill");
  const oledScopeEl = document.getElementById("oled-scope");
  const oledScopeCtx = oledScopeEl ? oledScopeEl.getContext("2d") : null;
  const hwFrameEl = document.querySelector(".hw-frame");

  if (oledScopeEl && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      oledVisible = Boolean(entries[0] && entries[0].isIntersecting);
    }, { threshold: 0.05 }).observe(oledScopeEl);
  }

  if (oledScopeEl) {
    const updateOledHover = (e) => {
      const r = oledScopeEl.getBoundingClientRect();
      oledHoverX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      drawOledScope();
    };
    oledScopeEl.addEventListener("pointerdown", updateOledHover, { passive: true });
    oledScopeEl.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse" || e.buttons > 0) updateOledHover(e);
    }, { passive: true });
    oledScopeEl.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse") {
        oledHoverX = null;
        drawOledScope();
      }
    });
    oledScopeEl.addEventListener("pointercancel", () => {
      oledHoverX = null;
      drawOledScope();
    });
    oledScopeEl.addEventListener("pointerleave", () => {
      oledHoverX = null;
      drawOledScope();
    });
  }

  function oledYAt(nx, cfg, h) {
    const t = nx * Math.PI * 2 * cfg.freq + shaderTime * 2.4;
    const y = h * cfg.base + Math.sin(t) * cfg.amp + Math.cos(t * 2.3 + 0.7) * (cfg.amp * 0.34);
    return Math.max(4, Math.min(h - 4, y));
  }

  function drawOledScope() {
    if (!oledScopeEl || !oledScopeCtx) return;
    const cfg = oledChannels[activeOledChannel] || oledChannels.cpu;
    const w = oledScopeEl.width;
    const h = oledScopeEl.height;
    oledScopeCtx.clearRect(0, 0, w, h);

    // Subtle oscilloscope grid
    oledScopeCtx.strokeStyle = "rgba(56, 242, 255, 0.08)";
    oledScopeCtx.lineWidth = 1;
    oledScopeCtx.beginPath();
    oledScopeCtx.moveTo(0, h * 0.5);
    oledScopeCtx.lineTo(w, h * 0.5);
    for (let gx = 40; gx < w; gx += 40) {
      oledScopeCtx.moveTo(gx, 0);
      oledScopeCtx.lineTo(gx, h);
    }
    oledScopeCtx.stroke();

    const drawWave = (stroke, lw) => {
      oledScopeCtx.strokeStyle = stroke;
      oledScopeCtx.lineWidth = lw;
      oledScopeCtx.beginPath();
      let lastY = h * cfg.base;
      for (let x = 0; x <= w - 12; x += 5) {
        const cy = oledYAt(x / w, cfg, h);
        lastY = cy;
        if (x === 0) oledScopeCtx.moveTo(x, cy);
        else oledScopeCtx.lineTo(x, cy);
      }
      oledScopeCtx.stroke();
      return lastY;
    };

    drawWave("rgba(56, 242, 255, 0.22)", 5);
    const tipY = drawWave("#38f2ff", 2);

    // Interactive inspection crosshair & live sample readout
    if (oledHoverX !== null) {
      const ix = Math.max(6, Math.min(w - 16, oledHoverX * w));
      const iy = oledYAt(ix / w, cfg, h);
      const norm = 1 - (iy - 4) / Math.max(1, h - 8);
      const sampleVal = cfg.unit === "GB"
        ? `${(norm * cfg.maxVal * 0.55).toFixed(1)} GB`
        : `${Math.round(norm * cfg.maxVal)} %`;

      oledScopeCtx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      oledScopeCtx.lineWidth = 1;
      oledScopeCtx.beginPath();
      oledScopeCtx.moveTo(ix, 0);
      oledScopeCtx.lineTo(ix, h);
      oledScopeCtx.stroke();

      oledScopeCtx.fillStyle = "#ffffff";
      oledScopeCtx.beginPath();
      oledScopeCtx.arc(ix, iy, 3.2, 0, Math.PI * 2);
      oledScopeCtx.fill();

      oledScopeCtx.font = "600 10px 'JetBrains Mono Variable', monospace";
      const labelX = ix > w - 68 ? ix - 44 : ix + 6;
      oledScopeCtx.fillText(sampleVal, labelX, 11);
    }

    // Live vertical level bar at right edge
    oledScopeCtx.fillStyle = "rgba(56, 242, 255, 0.35)";
    oledScopeCtx.fillRect(w - 6, tipY, 4, h - tipY);
    oledScopeCtx.fillStyle = "#ffffff";
    oledScopeCtx.fillRect(w - 7, tipY - 1, 6, 2.5);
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
      if (hwFrameEl) {
        hwFrameEl.classList.remove("is-pulsing");
        void hwFrameEl.offsetWidth;
        hwFrameEl.classList.add("is-pulsing");
        window.setTimeout(() => hwFrameEl.classList.remove("is-pulsing"), 280);
      }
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
  const blobSparksEl = document.getElementById("blob-sparks");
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

  function spawnBlobSparks() {
    if (!blobSparksEl || motionPaused || reducedQuery.matches) return;
    blobSparksEl.replaceChildren();
    for (let i = 0; i < 8; i++) {
      const dot = document.createElement("span");
      dot.className = "blob-spark";
      blobSparksEl.appendChild(dot);
      const angle = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = 90 + Math.random() * 55;
      if (dot.animate) {
        dot.animate([
          { transform: "translate(-50%, -50%) scale(1)", opacity: 0.95 },
          { transform: `translate(calc(-50% + ${(Math.cos(angle) * dist).toFixed(0)}px), calc(-50% + ${(Math.sin(angle) * dist).toFixed(0)}px)) scale(0.1)`, opacity: 0 }
        ], { duration: 540, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
      }
    }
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
    setGallerySpotlight(spot, 0.65);

    traitsEl.replaceChildren();
    [body[0], color[0], aura[0]].forEach((name, idx) => {
      if (idx > 0) traitsEl.append(" · ");
      const span = document.createElement("span");
      span.textContent = name;
      traitsEl.append(span);
    });
    if (traitsEl.animate && !motionPaused && !reducedQuery.matches) {
      traitsEl.animate([{ transform: "scale(0.92)", opacity: 0.5 }, { transform: "scale(1)", opacity: 1 }], { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
    if (blobBouncesEl) {
      blobBouncesEl.textContent = `${blobStep} trill`;
    }
    spawnBlobSparks();
    playSound("pop");
  }

  function pokeBlob() {
    if (!blobEl) return;
    blobEl.classList.add("is-blinking");
    window.setTimeout(() => blobEl.classList.remove("is-blinking"), 180);
    if (hasGsap && !motionPaused && !reducedQuery.matches) {
      window.gsap.fromTo(blobEl,
        { scaleX: 1.26, scaleY: 0.74 },
        { scaleX: 1, scaleY: 1, duration: 0.72, ease: "elastic.out(1.1, 0.34)", clearProps: "transform" }
      );
    }
    spawnBlobSparks();
    playSound("pop");
  }

  if (blobEl) {
    blobEl.addEventListener("click", pokeBlob);
    blobEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pokeBlob();
      }
    });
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
    if (document.body.classList.contains("is-editing")) return;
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
      if (!motionPaused && !reducedQuery.matches) {
        el.classList.remove("is-locked");
        void el.offsetWidth;
        el.classList.add("is-locked");
      }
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
    if (motionPaused || editQuery || reducedQuery.matches) {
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
     10. Museum-Grade Hi-DPI Generative Toybox (#bonus-shader)
     -------------------------------------------------------------------------- */
  const toyCanvas = document.getElementById("bonus-shader");
  const toyCtx = toyCanvas ? toyCanvas.getContext("2d") : null;
  const seedReadout = document.getElementById("terrain-seed-readout");
  const mutateBtn = document.getElementById("mutate-shader");
  const toyModeBtns = Array.from(document.querySelectorAll(".toy-btn"));
  const toyThumb = document.getElementById("toy-thumb");

  let toyVisible = false;
  let toyMode = "swarm";
  let toySeed = 104;
  let toyMX = 0.5;
  let toyMY = 0.5;
  let toyHover = false;
  let toyCssW = 1120;
  let toyCssH = 420;
  let toyDpr = 1;

  const SWARM_COLORS = ["#3c54ff", "#38f2ff", "#ff2a6d", "#d9a166", "#f4f3ee"];
  let swarmNodes = [];
  let flowParticles = [];
  let toyRipples = [];

  function seededRand(n) {
    const x = Math.sin(n * 127.1 + toySeed * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function resizeToybox() {
    if (!toyCanvas || !toyCtx) return;
    const r = toyCanvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(r.width || 1120));
    const h = Math.max(240, Math.round(r.height || 420));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== toyCssW || h !== toyCssH || dpr !== toyDpr) {
      toyCssW = w;
      toyCssH = h;
      toyDpr = dpr;
      toyCanvas.width = Math.round(w * dpr);
      toyCanvas.height = Math.round(h * dpr);
      toyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      toyCtx.fillStyle = "#04050a";
      toyCtx.fillRect(0, 0, toyCssW, toyCssH);
    }
  }

  function positionToyThumb(activeBtn) {
    if (!toyThumb || !activeBtn || !activeBtn.offsetWidth) return;
    toyThumb.style.width = `${activeBtn.offsetWidth}px`;
    toyThumb.style.transform = `translate3d(${Math.max(0, activeBtn.offsetLeft - 4)}px, 0, 0)`;
  }

  function rebuildToySystems() {
    swarmNodes = [];
    for (let i = 0; i < 105; i++) {
      const x = seededRand(i * 3 + 1);
      const y = seededRand(i * 3 + 2);
      swarmNodes.push({
        x, y,
        vx: (seededRand(i * 3 + 3) - 0.5) * 0.0024,
        vy: (seededRand(i * 3 + 4) - 0.5) * 0.0024,
        r: 1.8 + seededRand(i * 3 + 5) * 3.2,
        col: SWARM_COLORS[i % SWARM_COLORS.length],
        trail: [{ x, y }]
      });
    }
    flowParticles = [];
    for (let i = 0; i < 180; i++) {
      const x = seededRand(i * 5 + 11);
      const y = seededRand(i * 5 + 12);
      flowParticles.push({
        x, y, px: x, py: y,
        life: Math.floor(seededRand(i * 5 + 13) * 90),
        maxLife: 70 + Math.floor(seededRand(i * 5 + 14) * 70),
        col: SWARM_COLORS[i % 4]
      });
    }
  }
  resizeToybox();
  rebuildToySystems();
  if (toyModeBtns[0]) positionToyThumb(toyModeBtns[0]);
  window.addEventListener("resize", () => {
    resizeToybox();
    const active = toyModeBtns.find((b) => b.classList.contains("is-active"));
    if (active) positionToyThumb(active);
    drawToybox();
  }, { passive: true });

  const toyHintEl = document.getElementById("toybox-hint");
  function hideToyHint() {
    if (toyHintEl && !toyHintEl.classList.contains("is-hidden")) {
      toyHintEl.classList.add("is-hidden");
    }
  }

  if (toyCanvas) {
    const setToyPointer = (e) => {
      const r = toyCanvas.getBoundingClientRect();
      toyMX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      toyMY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      toyHover = true;
      hideToyHint();
    };

    toyCanvas.addEventListener("pointermove", setToyPointer, { passive: true });

    toyCanvas.addEventListener("pointerleave", () => {
      toyHover = false;
    });

    toyCanvas.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "mouse") toyHover = false;
    });

    toyCanvas.addEventListener("pointercancel", () => {
      toyHover = false;
    });

    toyCanvas.addEventListener("pointerdown", (e) => {
      setToyPointer(e);
      toyRipples.push({ x: toyMX, y: toyMY, born: shaderTime });
      if (toyRipples.length > 4) toyRipples.shift();
      if (toyMode === "swarm") {
        swarmNodes.forEach((n) => {
          const dx = n.x - toyMX;
          const dy = n.y - toyMY;
          const dist = Math.max(0.05, Math.hypot(dx, dy));
          n.vx += (dx / dist) * 0.013;
          n.vy += (dy / dist) * 0.013;
        });
      }
      playSound("pop");
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        toyVisible = Boolean(entries[0] && entries[0].isIntersecting);
        if (toyVisible) resizeToybox();
      }, { threshold: 0.04 }).observe(toyCanvas);
    }
  }

  function drawSwarm(w, h) {
    toyCtx.fillStyle = "rgba(4, 5, 10, 0.24)";
    toyCtx.fillRect(0, 0, w, h);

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
        const pull = toyHover ? 0.00025 : 0.00017;
        const swirl = toyHover ? 0.00023 : 0.00020;
        const repulse = d < 0.13 ? -0.0003 : 0;
        n.vx += (dx / d) * (pull + repulse) - (dy / d) * swirl;
        n.vy += (dy / d) * (pull + repulse) + (dx / d) * swirl;
        n.vx *= 0.972;
        n.vy *= 0.972;
        n.x += n.vx;
        n.y += n.vy;

        if (n.x < 0.02 || n.x > 0.98) { n.x = Math.max(0.02, Math.min(0.98, n.x)); n.vx *= -0.7; }
        if (n.y < 0.05 || n.y > 0.95) { n.y = Math.max(0.05, Math.min(0.95, n.y)); n.vy *= -0.7; }

        n.trail.push({ x: n.x, y: n.y });
        if (n.trail.length > 9) n.trail.shift();
      }

      const px = n.x * w;
      const py = n.y * h;

      // Neighbor constellation filaments
      for (let j = i + 1; j < Math.min(i + 7, swarmNodes.length); j++) {
        const m = swarmNodes[j];
        const dist = Math.hypot((m.x - n.x) * w, (m.y - n.y) * h);
        if (dist < 118) {
          toyCtx.strokeStyle = `rgba(56, 242, 255, ${(1 - dist / 118) * 0.22})`;
          toyCtx.lineWidth = 0.9;
          toyCtx.beginPath();
          toyCtx.moveTo(px, py);
          toyCtx.lineTo(m.x * w, m.y * h);
          toyCtx.stroke();
        }
      }

      // Silk ribbon trail + additive bloom core
      if (n.trail.length > 1) {
        toyCtx.save();
        toyCtx.globalCompositeOperation = "lighter";
        toyCtx.strokeStyle = n.col;
        toyCtx.globalAlpha = 0.44;
        toyCtx.lineWidth = n.r * 0.9;
        toyCtx.lineCap = "round";
        toyCtx.beginPath();
        toyCtx.moveTo(n.trail[0].x * w, n.trail[0].y * h);
        for (let k = 1; k < n.trail.length; k++) {
          toyCtx.lineTo(n.trail[k].x * w, n.trail[k].y * h);
        }
        toyCtx.stroke();
        toyCtx.restore();
      }

      toyCtx.save();
      toyCtx.globalCompositeOperation = "lighter";
      toyCtx.fillStyle = n.col;
      toyCtx.beginPath();
      toyCtx.arc(px, py, n.r, 0, Math.PI * 2);
      toyCtx.fill();
      toyCtx.restore();
    }

    // Shockwave rings from pointer clicks
    toyRipples = toyRipples.filter((r) => shaderTime - r.born < 1.1);
    toyRipples.forEach((rp) => {
      const age = shaderTime - rp.born;
      toyCtx.strokeStyle = `rgba(56, 242, 255, ${(1 - age / 1.1) * 0.55})`;
      toyCtx.lineWidth = 1.5;
      toyCtx.beginPath();
      toyCtx.arc(rp.x * w, rp.y * h, age * Math.max(w, h) * 0.36, 0, Math.PI * 2);
      toyCtx.stroke();
    });
  }

  function drawFlow(w, h) {
    // Persistent translucent ink fade creates genuine advected streamlines
    toyCtx.fillStyle = "rgba(4, 5, 10, 0.09)";
    toyCtx.fillRect(0, 0, w, h);

    const mx = toyHover ? toyMX : 0.5 + Math.cos(shaderTime * 0.4) * 0.18;
    const my = toyHover ? toyMY : 0.5 + Math.sin(shaderTime * 0.5) * 0.16;

    toyCtx.save();
    toyCtx.globalCompositeOperation = "lighter";
    toyCtx.lineCap = "round";
    for (let i = 0; i < flowParticles.length; i++) {
      const fp = flowParticles[i];
      fp.px = fp.x;
      fp.py = fp.y;

      const dx = fp.x - mx;
      const dy = fp.y - my;
      const dist = Math.hypot(dx, dy);
      const angle =
        Math.sin(fp.x * 6.2 + toySeed * 0.17 + shaderTime * 0.45) * 1.9 +
        Math.cos(fp.y * 5.1 - shaderTime * 0.38) * 1.6 +
        (Math.atan2(dy, dx) + Math.PI * 0.45) * Math.exp(-dist * 3.8);

      const stepLen = 0.0065 + Math.exp(-dist * 4.0) * 0.0055;
      if (!motionPaused) {
        fp.x += Math.cos(angle) * stepLen;
        fp.y += Math.sin(angle) * stepLen * (w / Math.max(1, h)) * 0.55;
        fp.life += 1;
      }

      if (fp.life > fp.maxLife || fp.x < 0 || fp.x > 1 || fp.y < 0 || fp.y > 1) {
        fp.x = (seededRand(i * 17 + fp.life + toySeed) + shaderTime * 0.03) % 1;
        fp.y = seededRand(i * 23 + fp.life + toySeed);
        fp.px = fp.x;
        fp.py = fp.y;
        fp.life = 0;
        continue;
      }

      const fade = Math.sin((fp.life / fp.maxLife) * Math.PI);
      toyCtx.strokeStyle = fp.col;
      toyCtx.globalAlpha = 0.28 + fade * 0.52;
      toyCtx.lineWidth = 1.3 + fade * 1.1;
      toyCtx.beginPath();
      toyCtx.moveTo(fp.px * w, fp.py * h);
      toyCtx.lineTo(fp.x * w, fp.y * h);
      toyCtx.stroke();
    }
    toyCtx.restore();
  }

  function drawTopo(w, h) {
    toyCtx.fillStyle = "#04050a";
    toyCtx.fillRect(0, 0, w, h);

    const rows = 26;
    const cols = 84;
    const mx = toyHover ? toyMX : 0.5;
    const my = toyHover ? toyMY : 0.5;
    toyRipples = toyRipples.filter((r) => shaderTime - r.born < 1.8);

    for (let r = 0; r < rows; r++) {
      const z = r / (rows - 1);
      const baseY = h * (0.16 + z * 0.78);
      const alpha = 0.20 + z * 0.78;

      toyCtx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const nx = c / cols;
        const x = nx * w;
        const d = Math.hypot(nx - mx, z - my);
        let ripple = 0;
        for (let k = 0; k < toyRipples.length; k++) {
          const rp = toyRipples[k];
          const age = shaderTime - rp.born;
          const rd = Math.hypot(nx - rp.x, z - rp.y);
          ripple += Math.sin(rd * 26 - age * 11) * Math.exp(-Math.abs(rd - age * 0.45) * 9) * Math.exp(-age * 1.4) * 28;
        }
        const wave =
          Math.sin(nx * 8.5 + z * 5.2 + toySeed * 0.25 + shaderTime * 0.9) * 18 +
          Math.cos(nx * 14.0 - z * 3.8 + toySeed * 0.11) * 9 +
          Math.exp(-d * 4.8) * -48 - ripple;
        const y = baseY + wave * (0.42 + z * 0.68);
        if (c === 0) toyCtx.moveTo(x, y);
        else toyCtx.lineTo(x, y);
      }

      // Fill obsidian occlusion polygon underneath so front ridges overlap rear ridges cleanly
      toyCtx.save();
      toyCtx.lineTo(w, h + 10);
      toyCtx.lineTo(0, h + 10);
      toyCtx.closePath();
      toyCtx.fillStyle = "#04050a";
      toyCtx.fill();
      toyCtx.restore();

      toyCtx.strokeStyle = r % 5 === 0
        ? `rgba(255, 42, 109, ${alpha * 0.9})`
        : r % 3 === 0
          ? `rgba(60, 84, 255, ${alpha})`
          : `rgba(56, 242, 255, ${alpha})`;
      toyCtx.lineWidth = 1.05 + z * 0.9;
      toyCtx.stroke();
    }
  }

  function drawToybox() {
    if (!toyCanvas || !toyCtx) return;
    if (toyMode === "swarm") drawSwarm(toyCssW, toyCssH);
    else if (toyMode === "flow") drawFlow(toyCssW, toyCssH);
    else drawTopo(toyCssW, toyCssH);
  }
  drawToybox();

  function mutateToySeed() {
    toySeed = 100 + ((toySeed + 37) % 899);
    if (seedReadout) seedReadout.textContent = `#${toySeed}`;
    rebuildToySystems();
    if (toyCtx && toyCanvas) {
      toyCtx.fillStyle = "#04050a";
      toyCtx.fillRect(0, 0, toyCssW, toyCssH);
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
      positionToyThumb(btn);
      if (toyCtx && toyCanvas) {
        toyCtx.fillStyle = "#04050a";
        toyCtx.fillRect(0, 0, toyCssW, toyCssH);
      }
      playSound("tick");
      drawToybox();
    });
  });

  /* --------------------------------------------------------------------------
     10b. Living Micro-Details: Coupled Wave-Ripple Om meg, Stat Motifs, Watermark
     -------------------------------------------------------------------------- */
  const aboutSec = document.getElementById("om-meg");
  const aboutCanvas = document.getElementById("about-ambient");
  const aboutCtx = aboutCanvas ? aboutCanvas.getContext("2d") : null;
  let aboutVisible = false;
  let aboutMX = 0.65;
  let aboutMY = 0.38;
  let aboutSmoothMX = 0.65;
  let aboutSmoothMY = 0.38;
  let aboutHover = false;
  let aboutRipples = [];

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

    aboutRipples = aboutRipples.filter((rp) => shaderTime - rp.born < 2.2);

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
        let isCobalt = false;

        if (dist < radius && dist > 0.1) {
          const force = Math.pow(1 - dist / radius, 2);
          px += (dx / dist) * force * 24;
          py += (dy / dist) * force * 24;
          alpha += force * 0.42;
          dotR += force * 1.45;
          isCobalt = true;
        }

        for (let k = 0; k < aboutRipples.length; k++) {
          const rp = aboutRipples[k];
          const age = shaderTime - rp.born;
          const rdx = x - rp.x * w;
          const rdy = y - rp.y * h;
          const rdist = Math.hypot(rdx, rdy);
          const front = age * 360;
          const envelope = Math.exp(-Math.abs(rdist - front) * 0.012) * Math.exp(-age * 1.35);
          if (envelope > 0.03 && rdist > 0.1) {
            const wave = Math.sin((rdist - front) * 0.05) * envelope;
            px += (rdx / rdist) * wave * 16;
            py += (rdy / rdist) * wave * 16;
            alpha = Math.max(alpha, 0.14 + envelope * 0.52);
            dotR = Math.max(dotR, 1.3 + envelope * 1.8);
            isCobalt = true;
          }
        }

        aboutCtx.fillStyle = isCobalt
          ? `rgba(22, 45, 255, ${Math.min(0.85, alpha).toFixed(3)})`
          : `rgba(13, 14, 20, ${alpha.toFixed(3)})`;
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

    aboutSec.addEventListener("pointerdown", (e) => {
      if (motionPaused) return;
      const r = aboutSec.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
      aboutRipples.push({ x: nx, y: ny, born: shaderTime });
      if (aboutRipples.length > 4) aboutRipples.shift();
      playSound("tick");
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

  // Tactile micro-tilt + glass light sheen on Rema 1000 note
  const remaCard = document.getElementById("rema-note");
  if (remaCard && finePointer.matches) {
    remaCard.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = remaCard.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width);
      const ny = (e.clientY - r.top) / Math.max(1, r.height);
      remaCard.style.setProperty("--rx", `${(nx * 100).toFixed(1)}%`);
      remaCard.style.setProperty("--ry", `${(ny * 100).toFixed(1)}%`);
      remaCard.style.transform = `perspective(700px) rotateY(${((nx - 0.5) * 6).toFixed(2)}deg) rotateX(${(-(ny - 0.5) * 5).toFixed(2)}deg) translateY(-2px)`;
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

  // Roblox pointer parallax, Minecraft voxel tick hover, and Python interactive console toggle
  const robloxSceneEl = document.querySelector(".stat-scene-roblox");
  const robloxBlockEls = Array.from(document.querySelectorAll(".motif-blocks .blk"));
  if (robloxSceneEl && robloxBlockEls.length && finePointer.matches) {
    robloxSceneEl.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = robloxSceneEl.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      const ny = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      robloxBlockEls.forEach((blk, idx) => {
        const depth = (idx + 1) * 14;
        blk.style.marginLeft = `${(nx * depth).toFixed(1)}px`;
        blk.style.marginTop = `${(ny * depth).toFixed(1)}px`;
      });
    }, { passive: true });
  }

  document.querySelectorAll("[data-jump-project]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.jumpProject || 0);
      jumpToProjectIndex(idx);
    });
  });

  const minecraftVoxels = Array.from(document.querySelectorAll(".motif-voxels span"));
  minecraftVoxels.forEach((cell, idx) => {
    cell.addEventListener("mouseenter", () => {
      if (finePointer.matches) playSound("tick");
    });
    cell.addEventListener("click", () => {
      const r0 = Math.floor(idx / 4);
      const c0 = idx % 4;
      playSound("pop");
      minecraftVoxels.forEach((nCell, nIdx) => {
        const dist = Math.abs(Math.floor(nIdx / 4) - r0) + Math.abs((nIdx % 4) - c0);
        window.setTimeout(() => {
          nCell.classList.add("is-pulse");
          window.setTimeout(() => nCell.classList.remove("is-pulse"), 260);
        }, dist * 65);
      });
    });
  });

  const ytScrubberBox = document.querySelector(".yt-scrubber");
  const ytFillEl = document.getElementById("yt-scrubber-fill");
  const ytTimeEl = document.getElementById("yt-timecode");
  if (ytScrubberBox && ytFillEl) {
    let ytScrubbing = false;
    function setYtRatio(clientX) {
      const r = ytScrubberBox.getBoundingClientRect();
      const p = Math.max(0.05, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
      ytFillEl.style.transform = `scaleX(${p.toFixed(4)})`;
      if (ytTimeEl) {
        const secs = Math.round(p * 60);
        ytTimeEl.textContent = secs >= 60 ? "01:00" : `00:${String(secs).padStart(2, "0")}`;
      }
    }
    ytScrubberBox.addEventListener("pointerdown", (e) => {
      ytScrubbing = true;
      try { ytScrubberBox.setPointerCapture(e.pointerId); } catch {}
      setYtRatio(e.clientX);
      playSound("tick");
    });
    ytScrubberBox.addEventListener("pointermove", (e) => {
      if (ytScrubbing) setYtRatio(e.clientX);
    });
    ytScrubberBox.addEventListener("pointerup", () => { ytScrubbing = false; });
    ytScrubberBox.addEventListener("pointercancel", () => { ytScrubbing = false; });
  }

  const pyEchoBtn = document.getElementById("py-echo");
  if (pyEchoBtn) {
    let pyIdx = 0;
    pyEchoBtn.addEventListener("click", () => {
      if (document.body.classList.contains("is-editing")) return;
      const cfgLines = getSiteContent()?.stats?.python?.codeLines;
      const pyLines = Array.isArray(cfgLines) && cfgLines.length
        ? cfgLines
        : [
            pyEchoBtn.getAttribute("data-py-full") || ">>> alder = 9",
            pyEchoBtn.getAttribute("data-py-2") || ">>> år_med_koding = 10",
            pyEchoBtn.getAttribute("data-py-3") || ">>> by = \"Oslo\""
          ];
      pyIdx = (pyIdx + 1) % pyLines.length;
      pyEchoBtn.dataset.pyActive = String(pyIdx);
      pyEchoBtn.textContent = pyLines[pyIdx];
      playSound("tick");
      if (pyEchoBtn.animate && !motionPaused && !reducedQuery.matches) {
        pyEchoBtn.animate([{ opacity: 0.4, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], { duration: 180 });
      }
    });
  }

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

  // Living Pointer Spotlights across Gallery, Checkpoint & Cobalt Contact + Watermark Inner Parallax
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
  const contactWatermarkInner = document.getElementById("contact-watermark-inner");
  if (contactSec && finePointer.matches) {
    contactSec.addEventListener("pointermove", (e) => {
      if (motionPaused) return;
      const r = contactSec.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width);
      const ny = (e.clientY - r.top) / Math.max(1, r.height);
      contactSec.style.setProperty("--cx", `${(nx * 100).toFixed(1)}%`);
      contactSec.style.setProperty("--cy", `${(ny * 100).toFixed(1)}%`);
      if (contactWatermarkInner) {
        contactWatermarkInner.style.transform = `translate3d(${((nx - 0.5) * 18).toFixed(1)}px, ${((ny - 0.5) * 18).toFixed(1)}px, 0)`;
      }
    }, { passive: true });
    contactSec.addEventListener("pointerleave", () => {
      if (contactWatermarkInner) contactWatermarkInner.style.transform = "";
    });
  }

  /* --------------------------------------------------------------------------
     11. Main Unified Animation Loop (WebGL + Canvases + Ribbon + Spring Cursor)
     -------------------------------------------------------------------------- */
  const ribbonTrack = document.getElementById("kinetic-ribbon-track");
  const factsTriptych = document.querySelector(".facts-triptych");
  let ribbonPos = 0;

  let cursorShown = false;
  let curTargetX = -100;
  let curTargetY = -100;
  let curRingX = -100;
  let curRingY = -100;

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
      if (heroImpulse < 10.0) heroImpulse += dt;
      stepStickerPhysics();
      if (portalVisible) drawBgShader();
      if (aboutVisible) drawAboutAmbient();
      if (oledVisible) drawOledScope();
      if (toyVisible) drawToybox();

      if (factsTriptych && window.innerWidth > 960) {
        const skewDeg = Math.abs(scrollVelocity) > 0.05 ? Math.max(-1.4, Math.min(1.4, scrollVelocity * 0.045)) : 0;
        factsTriptych.style.setProperty("--scroll-skew", `${skewDeg.toFixed(3)}deg`);
      }

      if (ribbonTrack) {
        const velBoost = Math.max(-0.025, Math.min(0.035, scrollVelocity * 0.0018));
        ribbonPos = (ribbonPos + (1.85 + velBoost * 60) * dt + 33.3333) % 33.3333;
        ribbonTrack.style.transform = `translate3d(-${ribbonPos.toFixed(3)}%, 0, 0)`;
      }

      if (finePointer.matches && cursorShown && cursorRing && cursorPill) {
        const k = 1 - Math.exp(-15 * dt);
        const dx = curTargetX - curRingX;
        const dy = curTargetY - curRingY;
        curRingX += dx * k;
        curRingY += dy * k;
        const speed = Math.min(0.28, Math.hypot(dx, dy) * 0.012);
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        cursorRing.style.transform = `translate3d(${curRingX.toFixed(1)}px, ${curRingY.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scale(${(1 + speed).toFixed(3)}, ${(1 - speed * 0.45).toFixed(3)})`;
        cursorPill.style.transform = `translate3d(${(curRingX + 18).toFixed(1)}px, ${(curRingY + 22).toFixed(1)}px, 0)`;
      }
    }

    window.requestAnimationFrame(mainLoop);
  }
  window.requestAnimationFrame(mainLoop);

  /* --------------------------------------------------------------------------
     12. Bevegelse av/på + Synk mot Mobilskuff
     -------------------------------------------------------------------------- */
  const motionToggle = document.getElementById("motion-toggle");
  const motionText = motionToggle ? motionToggle.querySelector(".motion-text") : null;
  const drawerMotionBtn = document.getElementById("drawer-motion-btn");

  function setMotionPaused(paused) {
    motionPaused = paused;
    document.documentElement.classList.toggle("motion-paused", paused);
    if (motionToggle) {
      motionToggle.setAttribute("aria-pressed", paused ? "true" : "false");
      motionToggle.classList.toggle("is-on", !paused);
    }
    if (motionText) motionText.textContent = paused ? "Bevegelse: av" : "Bevegelse: på";
    if (drawerMotionBtn) {
      drawerMotionBtn.textContent = paused ? "Bevegelse: av" : "Bevegelse: på";
      drawerMotionBtn.classList.toggle("is-on", !paused);
    }
    if (paused) {
      if (lenis) lenis.stop();
      lockAllStatCounters();
      document.querySelectorAll(".scrub-word").forEach((w) => { w.style.opacity = "1"; });
      statSceneEls.forEach((s) => { s.style.transform = ""; s.style.filter = ""; s.style.borderRadius = ""; });
      if (factsTriptych) factsTriptych.style.setProperty("--scroll-skew", "0deg");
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
  if (drawerMotionBtn) {
    drawerMotionBtn.addEventListener("click", () => {
      playSound("tick");
      setMotionPaused(!motionPaused);
    });
  }
  if (drawerSoundBtn) {
    drawerSoundBtn.addEventListener("click", () => setSoundEnabled(!soundEnabled));
  }
  reducedQuery.addEventListener("change", (e) => setMotionPaused(e.matches));

  /* --------------------------------------------------------------------------
     13. Two-Layer Elastic Magnetic Pull, 3D Tilt & Spring Stretch Cursor
     -------------------------------------------------------------------------- */
  if (finePointer.matches) {
    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      const inner = el.firstElementChild;
      el.addEventListener("pointermove", (e) => {
        if (motionPaused) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        if (hasGsap) {
          window.gsap.to(el, { x: dx * 0.28, y: dy * 0.28, duration: 0.32, ease: "power3.out", overwrite: "auto" });
          if (inner) window.gsap.to(inner, { x: dx * 0.1, y: dy * 0.1, duration: 0.32, ease: "power3.out", overwrite: "auto" });
        } else {
          el.style.transform = `translate3d(${(dx * 0.24).toFixed(1)}px, ${(dy * 0.24).toFixed(1)}px, 0)`;
        }
      });
      el.addEventListener("pointerleave", () => {
        if (hasGsap && !motionPaused) {
          window.gsap.to(el, { x: 0, y: 0, duration: 0.72, ease: "elastic.out(1, 0.36)", overwrite: "auto" });
          if (inner) window.gsap.to(inner, { x: 0, y: 0, duration: 0.72, ease: "elastic.out(1, 0.36)", overwrite: "auto" });
        } else {
          el.style.transform = "";
        }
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

    // Dark Obsidian CV Folio 3D tilt + pointer specular sheen & #mer-om-meg cross-highlight
    const cvCardEl = document.getElementById("cv-dossier-card");
    if (cvCardEl) {
      cvCardEl.addEventListener("pointermove", (e) => {
        if (motionPaused || document.body.classList.contains("is-editing")) return;
        const r = cvCardEl.getBoundingClientRect();
        const px = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
        const py = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
        const nx = px / 100 - 0.5;
        const ny = py / 100 - 0.5;
        cvCardEl.style.setProperty("--cvx", `${px.toFixed(1)}%`);
        cvCardEl.style.setProperty("--cvy", `${py.toFixed(1)}%`);
        cvCardEl.style.transform = `perspective(900px) rotateY(${(nx * 6).toFixed(2)}deg) rotateX(${(-ny * 5).toFixed(2)}deg)`;
      }, { passive: true });
      cvCardEl.addEventListener("pointerleave", () => {
        cvCardEl.style.transform = "";
      });
    }

    if (cursorEl) {
      window.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse" || document.body.classList.contains("is-editing")) return;
        curTargetX = e.clientX;
        curTargetY = e.clientY;
        if (!cursorShown) {
          cursorShown = true;
          curRingX = curTargetX;
          curRingY = curTargetY;
          cursorEl.style.opacity = "1";
        }
        if (cursorDot) {
          cursorDot.style.transform = `translate3d(${curTargetX.toFixed(1)}px, ${curTargetY.toFixed(1)}px, 0)`;
        }
        if (motionPaused && cursorRing && cursorPill) {
          cursorRing.style.transform = `translate3d(${curTargetX.toFixed(1)}px, ${curTargetY.toFixed(1)}px, 0)`;
          cursorPill.style.transform = `translate3d(${(curTargetX + 18).toFixed(1)}px, ${(curTargetY + 22).toFixed(1)}px, 0)`;
        }
        const hit = e.target instanceof Element ? e.target.closest("[data-cursor]") : null;
        if (hit) {
          cursorEl.classList.add("is-labeled");
          if (cursorPill) cursorPill.textContent = hit.getAttribute("data-cursor") || "";
        } else {
          cursorEl.classList.remove("is-labeled");
        }
      }, { passive: true });

      window.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") cursorEl.classList.add("is-pressed");
      }, { passive: true });
      window.addEventListener("pointerup", () => {
        cursorEl.classList.remove("is-pressed");
      }, { passive: true });

      document.addEventListener("mouseleave", () => {
        cursorEl.style.opacity = "0";
        cursorShown = false;
      });
    }
  }

  const moreChapterBlocks = Array.from(document.querySelectorAll(".more-about-block"));
  const focusTagBtns = Array.from(document.querySelectorAll(".focus-tag[data-focus-chapter]"));
  const activateMore = (idx) => {
    if (typeof window.__setActiveMoreChapter === "function") {
      window.__setActiveMoreChapter(idx);
    } else {
      moreChapterBlocks.forEach((b, i) => b.classList.toggle("is-active", i === idx));
    }
  };

  moreChapterBlocks.forEach((block, idx) => {
    block.addEventListener("pointerenter", () => activateMore(idx));
  });

  focusTagBtns.forEach((btn) => {
    const targetIdx = Number(btn.dataset.focusChapter || 0);
    btn.addEventListener("pointerenter", () => {
      if (!document.body.classList.contains("is-editing")) activateMore(targetIdx);
    });
    btn.addEventListener("click", () => {
      if (document.body.classList.contains("is-editing")) return;
      const alreadyActive = btn.classList.contains("is-active");
      focusTagBtns.forEach((b) => {
        const active = !alreadyActive && b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      activateMore(targetIdx);
      playSound("tick");
    });
  });

  /* --------------------------------------------------------------------------
     14. Copy Email med Pulsering & Checkmark-morph
     -------------------------------------------------------------------------- */
  const copyBtn = document.getElementById("copy-email");
  const copyLabel = document.getElementById("copy-email-label");
  const copyRipple = document.getElementById("copy-ripple");
  const contactSonar = document.getElementById("contact-sonar");
  const copyFeedback = document.getElementById("copy-feedback");
  let copyTimer = 0;

  async function copyEmail() {
    const c = getSiteContent()?.contact;
    const email = (c && c.email) || "contact@hoyem.dev";
    const copyTxt = (c && c.copyButton) || "Kopier e-post";
    const copiedTxt = (c && c.copiedButton) || "✓ Kopiert";
    const feedbackTxt = (c && c.copiedFeedback) || "E-posten er kopiert.";
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(email);
      }
      playSound("confirm");
      if (copyRipple) {
        copyRipple.classList.remove("is-bursting");
        void copyRipple.offsetWidth;
        copyRipple.classList.add("is-bursting");
      }
      if (contactSonar && !motionPaused && !reducedQuery.matches) {
        contactSonar.classList.remove("is-ringing");
        void contactSonar.offsetWidth;
        contactSonar.classList.add("is-ringing");
      }
      if (copyLabel) copyLabel.textContent = copiedTxt;
      if (copyFeedback) copyFeedback.textContent = feedbackTxt;
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        if (copyLabel) copyLabel.textContent = copyTxt;
        if (copyFeedback) copyFeedback.textContent = "";
      }, 2400);
    } catch {
      if (copyFeedback) copyFeedback.textContent = email;
    }
  }
  if (copyBtn) copyBtn.addEventListener("click", copyEmail);

  /* --------------------------------------------------------------------------
     14b. Curved-Wipe Mobil Navigasjonskuff (#mobile-drawer)
     -------------------------------------------------------------------------- */
  const mobileMenuBtn = document.getElementById("mobile-menu-btn");
  const mobileDrawer = document.getElementById("mobile-drawer");
  const mobileDrawerClose = document.getElementById("mobile-drawer-close");
  const drawerLinks = Array.from(document.querySelectorAll("[data-drawer-link]"));

  function openMobileDrawer() {
    if (!mobileDrawer) return;
    mobileDrawer.hidden = false;
    document.body.classList.add("cmd-open");
    if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "true");
    if (lenis) lenis.stop();
    playSound("tick");
    if (hasGsap && !motionPaused && !reducedQuery.matches) {
      window.gsap.fromTo(mobileDrawer,
        { clipPath: "circle(0% at 92% 4%)" },
        { clipPath: "circle(150% at 92% 4%)", duration: 0.45, ease: "power3.out" }
      );
      window.gsap.fromTo(drawerLinks,
        { y: 24, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.4, stagger: 0.05, delay: 0.08, ease: "power3.out" }
      );
    }
    if (mobileDrawerClose) mobileDrawerClose.focus();
  }

  function closeMobileDrawer(restoreFocus = true) {
    if (!mobileDrawer || mobileDrawer.hidden) return;
    const done = () => {
      mobileDrawer.hidden = true;
      mobileDrawer.style.clipPath = "";
      document.body.classList.remove("cmd-open");
      if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
      if (lenis && !motionPaused) lenis.start();
      if (restoreFocus && mobileMenuBtn) mobileMenuBtn.focus();
    };
    if (hasGsap && !motionPaused && !reducedQuery.matches) {
      window.gsap.to(mobileDrawer, {
        clipPath: "circle(0% at 92% 4%)",
        duration: 0.28,
        ease: "power2.in",
        onComplete: done
      });
    } else {
      done();
    }
  }

  if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileDrawer);
  if (mobileDrawerClose) mobileDrawerClose.addEventListener("click", () => closeMobileDrawer(true));
  const drawerCmdBtn = document.getElementById("drawer-cmd-btn");
  if (drawerCmdBtn) {
    drawerCmdBtn.addEventListener("click", () => {
      closeMobileDrawer(false);
      window.setTimeout(() => openPalette(drawerCmdBtn), 180);
    });
  }
  drawerLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      const href = link.getAttribute("href");
      if (href && href.startsWith("#")) {
        e.preventDefault();
        closeMobileDrawer(false);
        const target = document.querySelector(href);
        if (target) {
          window.setTimeout(() => scrollToTarget(target, 0.75), 140);
        }
      } else {
        closeMobileDrawer(false);
      }
    });
  });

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
    const cfg = getSiteContent();
    const mail = (cfg && cfg.contact && cfg.contact.email) || "contact@hoyem.dev";
    const p = (cfg && cfg.projects) || {};
    const cmds = [
      { label: "Gå til Prosjekter", hint: "Utstilling", action: () => scrollToTarget("#prosjekter") },
      { label: `Gå til ${(p.managetic && p.managetic.title) || "Managetic"}`, hint: "Hovedcase", action: () => jumpToProjectIndex(0, "#managetic") },
      { label: `Gå til ${(p.vortex && p.vortex.title) || "Vortex"}`, hint: "Rust-språk", action: () => jumpToProjectIndex(1, "#vortex") },
      { label: `Gå til ${(p.zero && p.zero.title) || "Zero IDE"}`, hint: "Redigerer", action: () => jumpToProjectIndex(2, "#zero-ide") },
      { label: `Gå til ${(p.gesp && p.gesp.title) || "gESP Zero"}`, hint: "Maskinvare", action: () => jumpToProjectIndex(3, "#gesp-zero") },
      { label: `Gå til ${(p.blobdle && p.blobdle.title) || "Blobdle"}`, hint: "Spill", action: () => jumpToProjectIndex(4, "#blobdle") },
      {
        label: galleryMode === "focus" ? "Prosjektvisning: Slisse-oversikt" : "Prosjektvisning: Fokus-modus",
        hint: "Utstilling",
        action: () => setGalleryMode(galleryMode === "focus" ? "overview" : "focus")
      },
      { label: "Gå til Om meg", hint: "CV & tidslinje", action: () => scrollToTarget("#om-meg") },
      { label: "Gå til Mer om meg", hint: "Bak koden", action: () => scrollToTarget("#mer-om-meg") },
      {
        label: "Last ned CV (PDF)",
        hint: "assets/cv.pdf",
        action: () => {
          const cv = getSiteContent()?.cv;
          const a = document.createElement("a");
          a.href = (cv && cv.file) || "assets/cv.pdf";
          a.download = (cv && cv.downloadName) || "Gard-Hoyem-CV.pdf";
          document.body.append(a);
          a.click();
          a.remove();
        }
      },
      { label: "Forhåndsvis CV", hint: "cv.html", action: () => window.open("cv.html", "_blank", "noopener,noreferrer") },
      { label: "Gå til Bonus", hint: "Statistikker", action: () => scrollToTarget("#bonus") },
      { label: "Gå til Kontakt", hint: mail, action: () => scrollToTarget("#kontakt") },
      { label: "Kjør Vortex-eksempel", hint: "Vortex", action: () => { jumpToProjectIndex(1, "#vortex"); evalVortex(true); } },
      { label: "Trill ny Blobdle", hint: "Blobdle", action: () => { jumpToProjectIndex(4, "#blobdle"); window.setTimeout(() => { if (rollBtn) rollBtn.click(); }, 350); } },
      { label: "Nytt lekegrind-frø", hint: "Prosedyrell", action: () => { scrollToTarget(".toybox-section"); mutateToySeed(); } },
      { label: "Kopier e-post", hint: mail, action: () => copyEmail() },
      { label: motionPaused ? "Skru på bevegelse" : "Skru av bevegelse", hint: "Tilpass", action: () => setMotionPaused(!motionPaused) },
      { label: soundEnabled ? "Skru av lyd" : "Skru på lyd", hint: "Taktil lyd", action: () => setSoundEnabled(!soundEnabled) },
      { label: "Pikselstørrelse: Glatt", hint: "Shader", action: () => setPixelSize(0) },
      { label: "Pikselstørrelse: 6 px", hint: "Shader", action: () => setPixelSize(6) },
      { label: "Pikselstørrelse: 8 px", hint: "Shader", action: () => setPixelSize(8) },
      { label: "Pikselstørrelse: 12 px", hint: "Shader", action: () => setPixelSize(12) }
    ];
    if (isLocalEditHost && window.__hoyemContent && typeof window.__hoyemContent.openEditor === "function") {
      cmds.splice(14, 0, {
        label: window.__hoyemEditorActive ? "Lukk tekstredigering" : "Rediger tekstinnhold",
        hint: "?edit (kun lokalt)",
        action: () => window.__hoyemContent.openEditor()
      });
    }
    return cmds;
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
    closeMobileDrawer(false);
    cmdReturnFocus = triggerEl || document.activeElement;
    cmdDialog.hidden = false;
    document.body.classList.add("cmd-open");
    if (cursorEl) cursorEl.classList.remove("is-labeled");
    if (lenis) lenis.stop();
    playSound("tick");
    if (hasGsap && !motionPaused && !reducedQuery.matches) {
      const backdrop = cmdDialog.querySelector(".cmd-backdrop");
      const box = cmdDialog.querySelector(".cmd-box");
      if (backdrop) window.gsap.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: "power2.out" });
      if (box) window.gsap.fromTo(box, { y: 16, scale: 0.96, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" });
    }
    if (cmdInput) {
      cmdInput.value = "";
      renderCmds("");
      cmdInput.focus({ preventScroll: true });
    }
  }

  function closePalette() {
    if (!cmdDialog || cmdDialog.hidden) return;
    cmdDialog.hidden = true;
    document.body.classList.remove("cmd-open");
    if (lenis && !motionPaused) lenis.start();
    if (cmdReturnFocus && typeof cmdReturnFocus.focus === "function") cmdReturnFocus.focus({ preventScroll: true });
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
    } else if (e.key === "Escape") {
      if (lightboxEl && !lightboxEl.hidden) closeLightbox();
      else if (cmdDialog && !cmdDialog.hidden) closePalette();
      else if (mobileDrawer && !mobileDrawer.hidden) closeMobileDrawer(true);
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && galleryEl && galleryMode === "focus") {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      const blocked = tag === "INPUT" || tag === "TEXTAREA" || (lightboxEl && !lightboxEl.hidden) || (cmdDialog && !cmdDialog.hidden) || (mobileDrawer && !mobileDrawer.hidden);
      if (blocked) return;
      const gr = galleryEl.getBoundingClientRect();
      if (gr.top <= window.innerHeight * 0.5 && gr.bottom >= window.innerHeight * 0.4) {
        e.preventDefault();
        jumpToProjectIndex(currentSlideIdx + (e.key === "ArrowRight" ? 1 : -1));
      }
    }
  });
})();
