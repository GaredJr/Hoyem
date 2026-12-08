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
  let lenis = null;
  let horizontalTween = null;
  let horizontalST = null;
  let scrollVelocity = 0;
  let shaderPixelSize = 0;

  /* --------------------------------------------------------------------------
     1. Live WebGL GLSL Full-Screen Fluid Shader (#bg-shader — glitch-free scroll)
     -------------------------------------------------------------------------- */
  const bgCanvas = document.getElementById("bg-shader");
  const shaderColors = {
    aR: 0.02, aG: 0.03, aB: 0.11,
    bR: 0.08, bG: 0.18, bB: 0.98,
    cR: 0.22, cG: 0.95, cB: 1.00
  };
  let targetPalette = [0.02, 0.03, 0.11, 0.08, 0.18, 0.98, 0.22, 0.95, 1.00];

  const palettes = {
    hero:      [0.02, 0.03, 0.11, 0.08, 0.18, 0.98, 0.22, 0.95, 1.00],
    managetic: [0.04, 0.05, 0.16, 0.24, 0.28, 0.88, 0.56, 0.62, 1.00],
    vortex:    [0.07, 0.03, 0.04, 0.72, 0.20, 0.09, 1.00, 0.58, 0.24],
    zero:      [0.03, 0.08, 0.07, 0.08, 0.34, 0.30, 0.85, 0.63, 0.40],
    gesp:      [0.02, 0.07, 0.12, 0.05, 0.42, 0.62, 0.22, 0.95, 1.00],
    blobdle:   [0.08, 0.04, 0.16, 0.48, 0.22, 0.88, 1.00, 0.36, 0.72],
    about:     [0.03, 0.05, 0.15, 0.10, 0.24, 0.92, 0.22, 0.95, 1.00],
    bonus:     [0.06, 0.02, 0.12, 0.88, 0.14, 0.42, 0.12, 0.90, 1.00],
    contact:   [0.04, 0.09, 0.58, 0.10, 0.22, 1.00, 0.25, 0.96, 1.00]
  };

  function morphShaderPalette(name) {
    const p = palettes[name];
    if (!p) return;
    targetPalette = p.slice();
    if (motionPaused || reducedQuery.matches) {
      shaderColors.aR = p[0]; shaderColors.aG = p[1]; shaderColors.aB = p[2];
      shaderColors.bR = p[3]; shaderColors.bG = p[4]; shaderColors.bB = p[5];
      shaderColors.cR = p[6]; shaderColors.cG = p[7]; shaderColors.cB = p[8];
      drawBgShader();
    }
  }

  function hslToRgb01(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [r + m, g + m, b + m];
  }

  let bgGl = null;
  let bgProgram = null;
  let bgUniforms = null;
  let mouseX = 0.5;
  let mouseY = 0.5;
  let smoothMX = 0.5;
  let smoothMY = 0.5;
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

  const BG_FRAG = `
    precision mediump float;
    uniform vec2 u_res;
    uniform float u_time;
    uniform vec2 u_mouse;
    uniform float u_scroll;
    uniform float u_vel;
    uniform float u_px;
    uniform vec3 u_colA;
    uniform vec3 u_colB;
    uniform vec3 u_colC;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      for (int i = 0; i < 3; i++) {
        v += a * noise(p);
        p = rot * p * 2.02;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 frag = gl_FragCoord.xy;
      if (u_px > 0.5) {
        frag = floor(frag / u_px) * u_px + u_px * 0.5;
      }
      vec2 uv = frag / u_res;
      float aspect = u_res.x / max(1.0, u_res.y);
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
      vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);

      float d = length(p - m);
      vec2 pull = normalize(p - m + 0.0001) * exp(-d * 3.2) * 0.18;

      float t = u_time * 0.20 + u_scroll * 0.65;
      vec2 q = vec2(
        fbm(p * 1.55 + vec2(t, -t * 0.55) - pull),
        fbm(p * 1.55 + vec2(-t * 0.6, t * 0.75) + vec2(3.1, 1.4))
      );
      float f = fbm(p * 1.95 + q * 1.75 + vec2(u_vel * 0.04, u_scroll * 0.85));

      // Chromatic topographic bands
      float bands = smoothstep(0.42, 0.58, sin(f * 14.0 - u_time * 0.6) * 0.5 + 0.5);
      vec3 col = mix(u_colA, u_colB, smoothstep(0.18, 0.78, f));
      col = mix(col, u_colC, pow(clamp(f * bands, 0.0, 1.0), 1.6) * 0.68);

      // Subtle pointer luminescence
      col += u_colC * exp(-d * 4.2) * 0.24;

      // Vignette for crisp foreground text readability
      float vig = 1.0 - smoothstep(0.45, 1.35, length(p));
      col *= (0.58 + 0.42 * vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function initBgShader() {
    if (!bgCanvas) return;
    try {
      bgGl = bgCanvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
      if (!bgGl) return;
      bgProgram = createQuadProgram(bgGl, BG_FRAG);
      if (!bgProgram) { bgGl = null; return; }
      bgGl.useProgram(bgProgram);
      bgUniforms = {
        res: bgGl.getUniformLocation(bgProgram, "u_res"),
        time: bgGl.getUniformLocation(bgProgram, "u_time"),
        mouse: bgGl.getUniformLocation(bgProgram, "u_mouse"),
        scroll: bgGl.getUniformLocation(bgProgram, "u_scroll"),
        vel: bgGl.getUniformLocation(bgProgram, "u_vel"),
        px: bgGl.getUniformLocation(bgProgram, "u_px"),
        colA: bgGl.getUniformLocation(bgProgram, "u_colA"),
        colB: bgGl.getUniformLocation(bgProgram, "u_colB"),
        colC: bgGl.getUniformLocation(bgProgram, "u_colC")
      };
      resizeBgShader();
    } catch {
      bgGl = null;
    }
  }

  let lastBgW = 0;
  let lastBgH = 0;
  let smoothScroll = 0;
  let smoothVel = 0;

  function getBgRenderScale() {
    return window.innerWidth <= 640 ? 0.32 : 0.42;
  }

  function resizeBgShader(force = false) {
    if (!bgCanvas || !bgGl) return;
    const scale = getBgRenderScale();
    const w = Math.max(1, Math.floor(window.innerWidth * scale));
    const h = Math.max(1, Math.floor(window.innerHeight * scale));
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
    const scale = getBgRenderScale();
    smoothMX += (mouseX - smoothMX) * 0.07;
    smoothMY += (mouseY - smoothMY) * 0.07;

    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const targetScroll = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    smoothScroll += (targetScroll - smoothScroll) * 0.07;

    const clampedVel = Math.max(-1.6, Math.min(1.6, scrollVelocity * 0.08));
    smoothVel += (clampedVel - smoothVel) * 0.07;

    // Silky per-frame color lerping — zero tween conflicts during fast scrolling
    const cLerp = 0.06;
    shaderColors.aR += (targetPalette[0] - shaderColors.aR) * cLerp;
    shaderColors.aG += (targetPalette[1] - shaderColors.aG) * cLerp;
    shaderColors.aB += (targetPalette[2] - shaderColors.aB) * cLerp;
    shaderColors.bR += (targetPalette[3] - shaderColors.bR) * cLerp;
    shaderColors.bG += (targetPalette[4] - shaderColors.bG) * cLerp;
    shaderColors.bB += (targetPalette[5] - shaderColors.bB) * cLerp;
    shaderColors.cR += (targetPalette[6] - shaderColors.cR) * cLerp;
    shaderColors.cG += (targetPalette[7] - shaderColors.cG) * cLerp;
    shaderColors.cB += (targetPalette[8] - shaderColors.cB) * cLerp;

    bgGl.useProgram(bgProgram);
    bgGl.uniform2f(bgUniforms.res, bgCanvas.width, bgCanvas.height);
    bgGl.uniform1f(bgUniforms.time, shaderTime);
    bgGl.uniform2f(bgUniforms.mouse, smoothMX, 1.0 - smoothMY);
    bgGl.uniform1f(bgUniforms.scroll, smoothScroll);
    bgGl.uniform1f(bgUniforms.vel, smoothVel);
    bgGl.uniform1f(bgUniforms.px, shaderPixelSize > 0 ? Math.max(2.0, shaderPixelSize * scale) : 0.0);
    bgGl.uniform3f(bgUniforms.colA, shaderColors.aR, shaderColors.aG, shaderColors.aB);
    bgGl.uniform3f(bgUniforms.colB, shaderColors.bR, shaderColors.bG, shaderColors.bB);
    bgGl.uniform3f(bgUniforms.colC, shaderColors.cR, shaderColors.cG, shaderColors.cB);
    bgGl.drawArrays(bgGl.TRIANGLE_STRIP, 0, 4);
  }

  /* --------------------------------------------------------------------------
     2. Bonusnivå — 3D Topografisk Prosedyrelt Terreng (#bonus-shader)
     -------------------------------------------------------------------------- */
  const bonusCanvas = document.getElementById("bonus-shader");
  const bonusCtx = bonusCanvas ? bonusCanvas.getContext("2d") : null;
  const seedReadout = document.getElementById("terrain-seed-readout");
  let bonusSeed = 1.04;
  let bonusTargetSeed = 1.04;
  let bonusSeedNum = 104;
  let bonusMX = 0.5;
  let bonusMY = 0.5;
  let bonusHover = false;

  function initBonusShader() {
    // Lightweight 2D perspective ridge field; keeps single WebGL context on #bg-shader
  }

  function ridgeNoise(x, z, seed, t) {
    const a = Math.sin(x * 3.1 + seed * 2.7 + t * 0.55) * Math.cos(z * 2.4 - seed * 1.9);
    const b = Math.sin(x * 6.4 - z * 4.2 + seed * 5.1 - t * 0.35) * 0.45;
    const c = Math.cos(x * 11.2 + z * 8.1 + seed * 3.3) * 0.18;
    return a + b + c;
  }

  function drawBonusShader() {
    if (!bonusCanvas || !bonusCtx) return;
    bonusSeed += (bonusTargetSeed - bonusSeed) * 0.12;

    const w = bonusCanvas.width;
    const h = bonusCanvas.height;
    bonusCtx.clearRect(0, 0, w, h);

    const rows = 22;
    const cols = 64;
    const topPad = h * 0.24;
    const rowSpan = (h * 0.72) / rows;

    for (let r = 0; r < rows; r++) {
      const zNorm = r / (rows - 1);
      const baseY = topPad + r * rowSpan;
      const depthFade = 0.22 + zNorm * 0.78;

      // Occlude lower layers cleanly so ridges read as solid 3D topography
      bonusCtx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const xNorm = c / cols;
        const px = xNorm * w;
        const edgeEnv = Math.sin(xNorm * Math.PI);
        const raw = ridgeNoise(xNorm * 2.4, zNorm * 2.2, bonusSeed, shaderTime);

        // Pointer lifts a smooth ridge peak under cursor
        const pd = Math.hypot(xNorm - bonusMX, zNorm - bonusMY);
        const lift = (bonusHover ? 34 : 10) * Math.exp(-pd * pd * 16);

        const elev = (raw * 24 + 14) * (0.28 + 0.72 * edgeEnv) + lift;
        const py = baseY - elev * (0.55 + zNorm * 0.55);

        if (c === 0) bonusCtx.moveTo(px, py);
        else bonusCtx.lineTo(px, py);
      }

      bonusCtx.lineTo(w, h);
      bonusCtx.lineTo(0, h);
      bonusCtx.closePath();
      bonusCtx.fillStyle = "rgba(5, 8, 22, 0.92)";
      bonusCtx.fill();

      // Stroke luminous ridge crest
      bonusCtx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const xNorm = c / cols;
        const px = xNorm * w;
        const edgeEnv = Math.sin(xNorm * Math.PI);
        const raw = ridgeNoise(xNorm * 2.4, zNorm * 2.2, bonusSeed, shaderTime);
        const pd = Math.hypot(xNorm - bonusMX, zNorm - bonusMY);
        const lift = (bonusHover ? 34 : 10) * Math.exp(-pd * pd * 16);
        const elev = (raw * 24 + 14) * (0.28 + 0.72 * edgeEnv) + lift;
        const py = baseY - elev * (0.55 + zNorm * 0.55);
        if (c === 0) bonusCtx.moveTo(px, py);
        else bonusCtx.lineTo(px, py);
      }

      if (r === rows - 2 || r === rows - 5) {
        bonusCtx.strokeStyle = `rgba(255, 42, 109, ${(0.55 + zNorm * 0.4).toFixed(2)})`;
        bonusCtx.lineWidth = 1.6;
      } else {
        bonusCtx.strokeStyle = `rgba(56, 242, 255, ${depthFade.toFixed(2)})`;
        bonusCtx.lineWidth = 0.9 + zNorm * 0.7;
      }
      bonusCtx.stroke();
    }
  }

  function mutateBonusSeed() {
    bonusTargetSeed += 1.37;
    bonusSeedNum = 100 + ((bonusSeedNum + 137) % 899);
    if (seedReadout) seedReadout.textContent = `FRØ #${bonusSeedNum}`;
    bonusSeed = bonusTargetSeed;
    drawBonusShader();
  }

  if (bonusCanvas) {
    bonusCanvas.addEventListener("pointermove", (e) => {
      const rect = bonusCanvas.getBoundingClientRect();
      bonusHover = true;
      bonusMX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      bonusMY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      if (motionPaused) drawBonusShader();
    });
    bonusCanvas.addEventListener("pointerleave", () => {
      bonusHover = false;
    });
    bonusCanvas.addEventListener("click", mutateBonusSeed);
  }
  const mutateBtn = document.getElementById("mutate-shader");
  if (mutateBtn) mutateBtn.addEventListener("click", mutateBonusSeed);

  /* --------------------------------------------------------------------------
     2b. Interaktivt Statistikk-arkiv (Spotlight + Ledger)
     -------------------------------------------------------------------------- */
  const statItems = [
    {
      idx: "01 / 05",
      cat: "Satisfactory-mods",
      fig: "2,5M+",
      unit: "visninger · 6 000+ nedlastinger",
      note: "Sammenlagt på flere mods jeg har laget. Litt vel mye tid i fabrikkbyggeren.",
      scale: 1.0
    },
    {
      idx: "02 / 05",
      cat: "Roblox",
      fig: "20k+",
      unit: "spillere",
      note: "Sammenlagt på flere spill gjennom årene — folk klikket faktisk på dem.",
      scale: 0.68
    },
    {
      idx: "03 / 05",
      cat: "Minecraft-modpacks",
      fig: "16k+",
      unit: "nedlastinger",
      note: "Begynte med «bare én mod til». Endte med hele modpacks.",
      scale: 0.62
    },
    {
      idx: "04 / 05",
      cat: "YouTube",
      fig: "100k+",
      unit: "visninger · 1K+ abonnenter",
      note: "Sammenlagt på flere kanaler. Algoritmen gjorde resten av jobben.",
      scale: 0.80
    },
    {
      idx: "05 / 05",
      cat: "Første Python-kurs",
      fig: "9 år",
      unit: "gammel",
      note: "Ungdomskurs i Python. Har ikke klart å legge det fra meg siden.",
      scale: 0.45
    }
  ];

  const statRows = Array.from(document.querySelectorAll(".stat-row"));
  const spotIndex = document.getElementById("spot-index");
  const spotCategory = document.getElementById("spot-category");
  const spotFigure = document.getElementById("spot-figure");
  const spotUnit = document.getElementById("spot-unit");
  const spotNote = document.getElementById("spot-note");
  const spotScaleFill = document.getElementById("spot-scale-fill");

  function selectStat(i) {
    const item = statItems[i];
    if (!item) return;
    statRows.forEach((row, idx) => {
      const active = idx === i;
      row.classList.toggle("is-active", active);
      row.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (spotIndex) spotIndex.textContent = item.idx;
    if (spotCategory) spotCategory.textContent = item.cat;
    if (spotFigure) spotFigure.textContent = item.fig;
    if (spotUnit) spotUnit.textContent = item.unit;
    if (spotNote) spotNote.textContent = item.note;
    if (spotScaleFill) spotScaleFill.style.transform = `scaleX(${item.scale})`;
  }

  statRows.forEach((row) => {
    const idx = Number(row.dataset.stat || 0);
    row.addEventListener("click", () => selectStat(idx));
    if (finePointer.matches) {
      row.addEventListener("pointerenter", () => selectStat(idx));
    }
  });

  initBgShader();
  initBonusShader();
  drawBgShader();
  drawBonusShader();
  window.addEventListener("resize", () => {
    resizeBgShader();
    drawBgShader();
  });

  window.addEventListener("pointermove", (e) => {
    mouseX = e.clientX / Math.max(1, window.innerWidth);
    mouseY = e.clientY / Math.max(1, window.innerHeight);
  }, { passive: true });

  /* --------------------------------------------------------------------------
     3. Unified Lenis + GSAP ScrollTrigger Clock + Shader Loop
     -------------------------------------------------------------------------- */
  const stickerEl = document.getElementById("sticker-btn");
  const slideVisuals = Array.from(document.querySelectorAll(".slide-visual"));
  const ribbons = [document.getElementById("ribbon-1"), document.getElementById("ribbon-2")];

  function initSmoothScroll() {
    if (!hasLenis || reducedQuery.matches) return;
    lenis = new window.Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true
    });
    window.__lenis = lenis;

    lenis.on("scroll", (e) => {
      scrollVelocity = e.velocity || 0;
      if (hasGsap) window.ScrollTrigger.update();
      if (!motionPaused) {
        if (stickerEl) {
          const tilt = Math.max(-9, Math.min(9, scrollVelocity * 0.45));
          stickerEl.style.setProperty("--sticker-tilt", `${tilt.toFixed(2)}deg`);
        }
        const skew = Math.max(-7, Math.min(7, scrollVelocity * 0.22));
        ribbons.forEach((r) => {
          if (r) r.style.transform = `skewX(${skew.toFixed(2)}deg)`;
        });
      }
    });
  }
  initSmoothScroll();

  let bonusInView = false;
  let scopeInView = false;
  let tickFrame = 0;
  if (bonusCanvas && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      bonusInView = entries.some((e) => e.isIntersecting);
      if (bonusInView) drawBonusShader();
    }, { rootMargin: "150px" }).observe(bonusCanvas);
  }
  const oledScopeEl = document.getElementById("oled-scope");
  if (oledScopeEl && "IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      scopeInView = entries.some((e) => e.isIntersecting);
      if (scopeInView) drawOledScope();
    }, { rootMargin: "200px" }).observe(oledScopeEl);
  }

  if (hasGsap) {
    window.gsap.ticker.add((time) => {
      if (!motionPaused) {
        if (lenis) lenis.raf(time * 1000);
        scrollVelocity *= 0.90;
        shaderTime += 0.016;
        tickFrame += 1;
        if (window.innerWidth > 640 || tickFrame % 2 === 0) drawBgShader();
        if (bonusInView && tickFrame % 2 === 0) drawBonusShader();
        if (scopeInView && tickFrame % 2 === 0) drawOledScope();
      }
    });
    window.gsap.ticker.lagSmoothing(0);
  } else {
    const loop = (t) => {
      if (!motionPaused) {
        if (lenis) lenis.raf(t);
        shaderTime += 0.016;
        tickFrame += 1;
        if (window.innerWidth > 640 || tickFrame % 2 === 0) drawBgShader();
        if (bonusInView && tickFrame % 2 === 0) drawBonusShader();
        if (scopeInView && tickFrame % 2 === 0) drawOledScope();
      }
      window.requestAnimationFrame(loop);
    };
    window.requestAnimationFrame(loop);
  }

  function scrollToTarget(target, customDuration = 0.85) {
    const isNum = typeof target === "number";
    if (lenis && !motionPaused && !reducedQuery.matches) {
      lenis.scrollTo(target, { offset: isNum ? 0 : -60, duration: customDuration });
    } else if (isNum) {
      window.scrollTo({ top: target, behavior: reducedQuery.matches ? "auto" : "smooth" });
    } else {
      const el = typeof target === "string" ? document.querySelector(target) : target;
      if (el) el.scrollIntoView({ behavior: reducedQuery.matches ? "auto" : "smooth" });
    }
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const href = link.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      scrollToTarget(href === "#top" ? 0 : target);
    });
  });

  if (stickerEl) {
    stickerEl.addEventListener("click", () => {
      if (!motionPaused && !reducedQuery.matches && stickerEl.animate) {
        stickerEl.animate(
          [
            { transform: "rotate(-4deg) scale(1)" },
            { transform: "rotate(3deg) scale(1.08)" },
            { transform: "rotate(-7deg) scale(0.96)" },
            { transform: "rotate(-4deg) scale(1)" }
          ],
          { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
      }
      scrollToTarget("#kontakt");
    });
  }

  /* --------------------------------------------------------------------------
     4. Split-Blade Intro Curtain + 3D Hero Word Unmask
     -------------------------------------------------------------------------- */
  const curtain = document.getElementById("intro-curtain");
  const curtainPct = document.getElementById("curtain-pct");
  const curtainFill = document.getElementById("curtain-fill");
  const heroWords = document.querySelectorAll(".hero-headline .h-word");

  function skipIntroNow() {
    if (curtain) curtain.classList.add("is-done");
    if (hasGsap) {
      window.gsap.set(heroWords, { yPercent: 0, rotateX: 0, opacity: 1 });
      window.gsap.set([".hero-eyebrow", ".sticker-badge", ".hero-bottom"], { opacity: 1, y: 0 });
    }
  }

  function runIntro() {
    if (!hasGsap || fastQuery || reducedQuery.matches || !curtain) {
      skipIntroNow();
      return;
    }

    const prog = { val: 0 };
    window.gsap.set(heroWords, { yPercent: 115, rotateX: -55, opacity: 0 });
    window.gsap.set([".hero-eyebrow", ".sticker-badge", ".hero-bottom"], { y: 18, opacity: 0 });

    const tl = window.gsap.timeline({
      defaults: { ease: "power3.out" },
      onComplete: () => curtain.classList.add("is-done")
    });

    tl.to(prog, {
      val: 100,
      duration: 0.48,
      ease: "power2.inOut",
      onUpdate: () => {
        const n = Math.round(prog.val);
        if (curtainPct) curtainPct.textContent = String(n).padStart(2, "0");
        if (curtainFill) curtainFill.style.transform = `scaleX(${n / 100})`;
      }
    })
    .to(".curtain-center", { opacity: 0, scale: 0.94, duration: 0.22 }, "+=0.04")
    .to(".shutter-top", { yPercent: -102, duration: 0.46, ease: "power4.inOut" }, "<")
    .to(".shutter-bottom", { yPercent: 102, duration: 0.46, ease: "power4.inOut" }, "<")
    .to(heroWords, {
      yPercent: 0,
      rotateX: 0,
      opacity: 1,
      duration: 0.56,
      stagger: 0.065,
      ease: "power4.out"
    }, "-=0.26")
    .to([".hero-eyebrow", ".sticker-badge", ".hero-bottom"], {
      y: 0,
      opacity: 1,
      duration: 0.42,
      stagger: 0.05
    }, "-=0.36");
  }
  runIntro();

  /* --------------------------------------------------------------------------
     5. Full Scroll Choreography (Pinned Horizontal Gallery + Shaders + Scrubs)
     -------------------------------------------------------------------------- */
  const galleryTabs = Array.from(document.querySelectorAll(".gallery-tab"));
  const galleryIdxEl = document.getElementById("gallery-idx");
  const galleryBarFill = document.getElementById("gallery-bar-fill");
  const slides = Array.from(document.querySelectorAll(".slide"));
  const slidePalettes = ["managetic", "vortex", "zero", "gesp", "blobdle"];

  function setGalleryUI(idx, ratio) {
    galleryTabs.forEach((tab, i) => {
      const active = i === idx;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (galleryIdxEl) galleryIdxEl.textContent = String(idx + 1).padStart(2, "0");
    if (galleryBarFill) galleryBarFill.style.transform = `scaleX(${Math.max(0.08, ratio)})`;
  }

  function initScrollChoreography() {
    if (!hasGsap) return;

    const mm = window.gsap.matchMedia();

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // Opposing horizontal kinetic ribbons on scroll
      window.gsap.to("#ribbon-1", {
        xPercent: -18,
        ease: "none",
        scrollTrigger: { trigger: ".kinetic-ribbon", start: "top bottom", end: "bottom top", scrub: 0.5 }
      });
      window.gsap.fromTo(
        "#ribbon-2",
        { xPercent: -18 },
        {
          xPercent: 0,
          ease: "none",
          scrollTrigger: { trigger: ".kinetic-ribbon", start: "top bottom", end: "bottom top", scrub: 0.5 }
        }
      );

      // Variable font wdth scrub on section headings
      document.querySelectorAll(".scrub-display").forEach((el) => {
        window.gsap.fromTo(
          el,
          { "--wdth": 75 },
          {
            "--wdth": 100,
            ease: "none",
            scrollTrigger: { trigger: el, start: "top 88%", end: "top 44%", scrub: 0.5 }
          }
        );
      });

      // Timeline beam scrub
      const tlFill = document.getElementById("timeline-fill");
      if (tlFill) {
        window.gsap.to(tlFill, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { trigger: ".timeline-stage", start: "top 82%", end: "top 40%", scrub: 0.5 }
        });
      }

      // Opposing hazard bands on Checkpoint
      window.gsap.to("#hazard-1", {
        xPercent: -20,
        ease: "none",
        scrollTrigger: { trigger: ".checkpoint", start: "top bottom", end: "bottom top", scrub: 0.4 }
      });
      window.gsap.fromTo(
        "#hazard-2",
        { xPercent: -20 },
        {
          xPercent: 0,
          ease: "none",
          scrollTrigger: { trigger: ".checkpoint", start: "top bottom", end: "bottom top", scrub: 0.4 }
        }
      );

      // Chapter WebGL palette transitions
      window.ScrollTrigger.create({ trigger: "#hero", start: "top 60%", end: "bottom 40%", onEnter: () => morphShaderPalette("hero"), onEnterBack: () => morphShaderPalette("hero") });
      window.ScrollTrigger.create({ trigger: "#om-meg", start: "top 55%", end: "bottom 45%", onEnter: () => morphShaderPalette("about"), onEnterBack: () => morphShaderPalette("about") });
      window.ScrollTrigger.create({ trigger: "#bonus", start: "top 55%", end: "bottom 45%", onEnter: () => morphShaderPalette("bonus"), onEnterBack: () => morphShaderPalette("bonus") });
      window.ScrollTrigger.create({ trigger: "#kontakt", start: "top 65%", end: "bottom bottom", onEnter: () => morphShaderPalette("contact"), onEnterBack: () => morphShaderPalette("contact") });

      // Truth-value rolling counters in Bonusnivå (no bounce/overshoot!)
      document.querySelectorAll("[data-count-target]").forEach((el) => {
        const target = parseFloat(el.getAttribute("data-count-target") || "0");
        const suffix = el.getAttribute("data-count-suffix") || "";
        const dec = parseInt(el.getAttribute("data-count-decimal") || "0", 10);
        const sep = el.getAttribute("data-count-sep") || "";
        const state = { v: 0 };

        window.ScrollTrigger.create({
          trigger: el,
          start: "top 90%",
          once: true,
          onEnter: () => {
            window.gsap.to(state, {
              v: target,
              duration: 0.9,
              ease: "power2.out",
              onUpdate: () => {
                let txt = dec > 0 ? state.v.toFixed(dec).replace(".", ",") : String(Math.round(state.v));
                if (sep && txt.length > 3) txt = txt.slice(0, -3) + sep + txt.slice(-3);
                el.textContent = txt + suffix;
              }
            });
          }
        });
      });
    });

    // Desktop Pinned Horizontal Gallery
    mm.add("(min-width: 961px) and (prefers-reduced-motion: no-preference)", () => {
      const track = document.getElementById("gallery-track");
      const gallery = document.getElementById("prosjekter");
      if (!track || !gallery || slides.length < 2) return;

      const getDist = () => Math.max(0, track.scrollWidth - window.innerWidth);

      let lastSlideIdx = -1;
      horizontalTween = window.gsap.to(track, {
        x: () => -getDist(),
        ease: "none",
        scrollTrigger: {
          trigger: gallery,
          pin: true,
          scrub: 0.65,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          end: () => "+=" + getDist(),
          onEnter: () => { lastSlideIdx = 0; morphShaderPalette("managetic"); },
          onUpdate: (self) => {
            const p = self.progress;
            const idx = Math.min(slides.length - 1, Math.round(p * (slides.length - 1)));
            setGalleryUI(idx, p);
            if (idx !== lastSlideIdx) {
              lastSlideIdx = idx;
              morphShaderPalette(slidePalettes[idx] || "managetic");
            }

            // Velocity-based 3D gallery inertia skew on visible visuals
            const lean = Math.max(-5, Math.min(5, scrollVelocity * 0.16));
            slideVisuals.forEach((v) => {
              v.style.transform = `perspective(1000px) rotateY(${lean.toFixed(2)}deg)`;
            });
          }
        }
      });
      horizontalST = horizontalTween.scrollTrigger;

      // Panel 01 triggers vertically off #prosjekter (never containerAnimation)
      window.gsap.from(".slide-managetic .phone-aperture", {
        y: 44,
        scale: 0.92,
        opacity: 0.4,
        scrollTrigger: {
          trigger: gallery,
          start: "top 80%",
          end: "top 15%",
          scrub: 0.5
        }
      });

      // Panels 02..05 animate off containerAnimation
      slides.slice(1).forEach((slide) => {
        const ghost = slide.querySelector(".slide-ghost-num");
        const aperture = slide.querySelector(".zero-chassis, .hw-frame, .vx-monolith, .blob-stage-box");
        if (ghost) {
          window.gsap.fromTo(
            ghost,
            { x: 90 },
            {
              x: -90,
              ease: "none",
              scrollTrigger: {
                trigger: slide,
                containerAnimation: horizontalTween,
                start: "left right",
                end: "right left",
                scrub: true
              }
            }
          );
        }
        if (aperture) {
          window.gsap.fromTo(
            aperture,
            { clipPath: "inset(8% 8% 8% 8%)", scale: 0.94 },
            {
              clipPath: "inset(0% 0% 0% 0%)",
              scale: 1,
              ease: "power2.out",
              scrollTrigger: {
                trigger: slide,
                containerAnimation: horizontalTween,
                start: "left 88%",
                end: "left 30%",
                scrub: 0.5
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

    // Active section highlight in top nav
    ["prosjekter", "om-meg", "bonus", "kontakt"].forEach((id) => {
      const sec = document.getElementById(id);
      const navLink = document.querySelector(`.mast-nav a[data-nav="${id}"]`);
      if (!sec || !navLink) return;
      window.ScrollTrigger.create({
        trigger: sec,
        start: "top 45%",
        end: "bottom 45%",
        onToggle: (self) => {
          if (self.isActive) {
            document.querySelectorAll(".mast-nav a").forEach((a) => a.classList.remove("is-active"));
            navLink.classList.add("is-active");
          }
        }
      });
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        window.ScrollTrigger.refresh();
      });
    }
  }
  initScrollChoreography();

  // Gallery jump pills work on BOTH pinned desktop and stacked mobile
  galleryTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const idx = Number(tab.dataset.index || 0);
      const ratio = (idx + 1) / Math.max(1, slides.length);
      setGalleryUI(idx, ratio);
      morphShaderPalette(slidePalettes[idx] || "managetic");
      if (horizontalST && window.innerWidth > 960 && !reducedQuery.matches) {
        const targetRatio = idx / Math.max(1, slides.length - 1);
        const y = horizontalST.start + (horizontalST.end - horizontalST.start) * targetRatio;
        scrollToTarget(y, 0.45);
      } else {
        const slide = slides[idx];
        if (slide) scrollToTarget(slide, 0.45);
      }
    });
  });

  /* --------------------------------------------------------------------------
     6. Pixel Size Uniform Control (Glatt / 6 px / 8 px / 12 px)
     -------------------------------------------------------------------------- */
  function setPixelSize(px) {
    shaderPixelSize = px;
    document.querySelectorAll(".px-btn").forEach((b) => {
      const active = Number(b.dataset.px) === px;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    drawBgShader();
    drawBonusShader();
  }

  document.querySelectorAll(".px-btn").forEach((btn) => {
    btn.addEventListener("click", () => setPixelSize(Number(btn.dataset.px || 0)));
  });

  /* --------------------------------------------------------------------------
     7. Bevegelse av/på
     -------------------------------------------------------------------------- */
  const motionToggle = document.getElementById("motion-toggle");
  const motionText = motionToggle ? motionToggle.querySelector(".motion-text") : null;

  function setMotionPaused(paused) {
    motionPaused = paused;
    document.documentElement.classList.toggle("motion-paused", paused);
    if (motionToggle) motionToggle.setAttribute("aria-pressed", paused ? "true" : "false");
    if (motionText) motionText.textContent = paused ? "Bevegelse: av" : "Bevegelse: på";
    if (paused) {
      if (lenis) lenis.stop();
      drawBgShader();
      drawBonusShader();
    } else if (lenis) {
      lenis.start();
    }
  }

  if (motionToggle) {
    setMotionPaused(reducedQuery.matches);
    motionToggle.addEventListener("click", () => setMotionPaused(!motionPaused));
  }
  reducedQuery.addEventListener("change", (e) => setMotionPaused(e.matches));

  /* --------------------------------------------------------------------------
     8. Magnetic Pull, 3D Tilt & Morphing Custom Cursor
     -------------------------------------------------------------------------- */
  const cursorEl = document.getElementById("cursor");
  const cursorPill = document.getElementById("cursor-pill");
  let cursorShown = false;

  if (finePointer.matches) {
    document.querySelectorAll("[data-magnetic]").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        if (motionPaused) return;
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * 0.2;
        const dy = (e.clientY - (r.top + r.height / 2)) * 0.24;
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
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        child.style.transform = `perspective(900px) rotateY(${(nx * 8).toFixed(2)}deg) rotateX(${(-ny * 6).toFixed(2)}deg)`;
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
     9. Project Interactions: Vortex, gESP Zero & Blobdle
     -------------------------------------------------------------------------- */
  const runVxBtn = document.getElementById("run-vx");
  const vxResult = document.getElementById("vx-result");
  if (runVxBtn && vxResult) {
    runVxBtn.addEventListener("click", () => {
      vxResult.textContent = "70\nVortex";
      if (!motionPaused && !reducedQuery.matches && vxResult.animate) {
        vxResult.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220 });
      }
    });
  }

  // Zero IDE theme accent preview + shader sync
  const zeroThemeMap = {
    ember:  { accent: "#d9a166", badge: "EMBER",  pal: [0.05, 0.04, 0.04, 0.42, 0.22, 0.14, 0.85, 0.63, 0.40] },
    ink:    { accent: "#9aa5c4", badge: "INK",    pal: [0.03, 0.04, 0.09, 0.16, 0.20, 0.38, 0.62, 0.68, 0.85] },
    marine: { accent: "#45dce8", badge: "MARINE", pal: [0.02, 0.08, 0.10, 0.06, 0.36, 0.42, 0.27, 0.86, 0.91] },
    paper:  { accent: "#ece3cf", badge: "PAPER",  pal: [0.07, 0.07, 0.06, 0.30, 0.29, 0.25, 0.92, 0.89, 0.81] }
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
      targetPalette = cfg.pal.slice();
      if (motionPaused || reducedQuery.matches) drawBgShader();
    });
  });

  // gESP Zero channels + live OLED oscilloscope waveform
  const oledChannels = {
    cpu: { text: "CPU 38 %", fill: 0.38, freq: 2.2, amp: 12, base: 0.56 },
    gpu: { text: "GPU 42 %", fill: 0.42, freq: 3.6, amp: 15, base: 0.48 },
    ram: { text: "RAM 8,8 / 32 GB", fill: 0.275, freq: 0.9, amp: 4, base: 0.66 }
  };
  let activeOledChannel = "cpu";
  const oledReadout = document.getElementById("oled-readout");
  const oledMeterFill = document.getElementById("oled-meter-fill");
  const oledScopeCtx = oledScopeEl ? oledScopeEl.getContext("2d") : null;

  function drawOledScope() {
    if (!oledScopeEl || !oledScopeCtx) return;
    const cfg = oledChannels[activeOledChannel] || oledChannels.cpu;
    const w = oledScopeEl.width;
    const h = oledScopeEl.height;
    oledScopeCtx.clearRect(0, 0, w, h);

    // Subtle grid lines
    oledScopeCtx.strokeStyle = "rgba(56, 242, 255, 0.14)";
    oledScopeCtx.lineWidth = 1;
    oledScopeCtx.beginPath();
    oledScopeCtx.moveTo(0, h * 0.5);
    oledScopeCtx.lineTo(w, h * 0.5);
    oledScopeCtx.stroke();

    // Pixel-stepped live waveform
    oledScopeCtx.strokeStyle = "#38f2ff";
    oledScopeCtx.lineWidth = 2;
    oledScopeCtx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const t = (x / w) * Math.PI * 2 * cfg.freq + shaderTime * 2.4;
      const y = h * cfg.base
        + Math.sin(t) * cfg.amp
        + Math.cos(t * 2.3 + 0.7) * (cfg.amp * 0.32);
      const clampedY = Math.max(4, Math.min(h - 4, y));
      if (x === 0) oledScopeCtx.moveTo(x, clampedY);
      else oledScopeCtx.lineTo(x, clampedY);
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
      drawOledScope();
    });
  });

  const blobSlide = document.getElementById("blobdle");
  const blobEl = document.getElementById("blob-creature");
  const rollBtn = document.getElementById("roll");
  const traitsEl = document.getElementById("traits");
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

    // Pulse live WebGL shader smoothly to match the rolled blob hue!
    const rgb = hslToRgb01(color[1], 0.78, 0.52);
    targetPalette = [0.06, 0.04, 0.14, rgb[0], rgb[1], rgb[2], 0.95, 0.92, 1.0];
    if (motionPaused || reducedQuery.matches) {
      shaderColors.bR = rgb[0]; shaderColors.bG = rgb[1]; shaderColors.bB = rgb[2];
      drawBgShader();
    }

    traitsEl.replaceChildren();
    [body[0], color[0], aura[0]].forEach((name, idx) => {
      if (idx > 0) traitsEl.append(" · ");
      const span = document.createElement("span");
      span.textContent = name;
      traitsEl.append(span);
    });
    blobSlide.classList.add("has-landed");
  }

  if (rollBtn && blobSlide) {
    rollBtn.addEventListener("click", () => {
      if (rollBtn.getAttribute("aria-disabled") === "true") return;
      blobSlide.classList.remove("has-landed");
      if (motionPaused || reducedQuery.matches) {
        applyBlobRoll();
        return;
      }
      rollBtn.setAttribute("aria-disabled", "true");
      blobSlide.classList.add("is-rolling");
      window.setTimeout(applyBlobRoll, 420);
      window.setTimeout(() => {
        blobSlide.classList.remove("is-rolling");
        rollBtn.removeAttribute("aria-disabled");
      }, 680);
    });
  }

  /* --------------------------------------------------------------------------
     10. Copy Email
     -------------------------------------------------------------------------- */
  const copyBtn = document.getElementById("copy-email");
  const copyFeedback = document.getElementById("copy-feedback");

  async function copyEmail() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText("contact@hoyem.dev");
      }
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
     11. Kommandopalett (Ctrl/⌘ K)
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

  function jumpToProjectIndex(idx, id) {
    if (horizontalST && window.innerWidth > 960 && !reducedQuery.matches) {
      const ratio = idx / Math.max(1, slides.length - 1);
      scrollToTarget(horizontalST.start + (horizontalST.end - horizontalST.start) * ratio, 0.55);
    } else {
      scrollToTarget(id, 0.55);
    }
  }

  function getCommands() {
    return [
      { label: "Gå til Prosjekter", hint: "Utstilling", action: () => scrollToTarget("#prosjekter") },
      { label: "Gå til Managetic", hint: "Hovedcase", action: () => jumpToProjectIndex(0, "#managetic") },
      { label: "Gå til Vortex", hint: "Rust-språk", action: () => jumpToProjectIndex(1, "#vortex") },
      { label: "Gå til Zero IDE", hint: "Redigerer", action: () => jumpToProjectIndex(2, "#zero-ide") },
      { label: "Gå til gESP Zero", hint: "Maskinvare", action: () => jumpToProjectIndex(3, "#gesp-zero") },
      { label: "Gå til Blobdle", hint: "Spill", action: () => jumpToProjectIndex(4, "#blobdle") },
      { label: "Gå til Om meg", hint: "CV & tidslinje", action: () => scrollToTarget("#om-meg") },
      { label: "Gå til Bonus", hint: "Statistikker", action: () => scrollToTarget("#bonus") },
      { label: "Gå til Kontakt", hint: "contact@hoyem.dev", action: () => scrollToTarget("#kontakt") },
      { label: "Kopier e-post", hint: "contact@hoyem.dev", action: () => copyEmail() },
      { label: motionPaused ? "Skru på bevegelse" : "Skru av bevegelse", hint: "Tilpass", action: () => setMotionPaused(!motionPaused) },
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
