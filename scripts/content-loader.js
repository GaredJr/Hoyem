(() => {
  "use strict";

  function isLocalEnvironment() {
    const proto = window.location.protocol;
    const host = (window.location.hostname || "").toLowerCase();
    return (
      proto === "file:" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local")
    );
  }

  const DRAFT_KEY = "hoyem_content_draft_v1";
  const isLocalEnv = isLocalEnvironment();
  const isEditMode = isLocalEnv && new URLSearchParams(window.location.search).has("edit");

  function deepClone(val) {
    if (Array.isArray(val)) return val.map(deepClone);
    if (val && typeof val === "object") {
      const out = {};
      Object.keys(val).forEach((k) => { out[k] = deepClone(val[k]); });
      return out;
    }
    return val;
  }

  function mergeDeep(base, override) {
    if (Array.isArray(base) && Array.isArray(override)) {
      return base.map((item, i) => (i < override.length ? mergeDeep(item, override[i]) : deepClone(item)));
    }
    if (base && typeof base === "object" && !Array.isArray(base) && override && typeof override === "object" && !Array.isArray(override)) {
      const out = deepClone(base);
      Object.keys(override).forEach((k) => {
        if (k in base) out[k] = mergeDeep(base[k], override[k]);
        else out[k] = deepClone(override[k]);
      });
      return out;
    }
    return override !== undefined ? deepClone(override) : deepClone(base);
  }

  function getByPath(obj, path) {
    if (!obj || !path) return undefined;
    const parts = path.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setByPath(obj, path, value) {
    if (!obj || !path) return;
    const parts = path.split(".");
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (cur[p] == null || typeof cur[p] !== "object") {
        cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = value;
  }

  function formatStatValue(count, dec, sep, suffix) {
    const num = Number(count);
    if (!Number.isFinite(num)) return String(count || "") + (suffix || "");
    const d = Math.max(0, parseInt(dec || "0", 10) || 0);
    let txt = d > 0 ? num.toFixed(d).replace(".", ",") : String(Math.round(num));
    if (sep && txt.length > 3) {
      txt = txt.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    }
    return txt + (suffix || "");
  }

  const publishedData = window.SITE_CONTENT ? deepClone(window.SITE_CONTENT) : {};
  let data = deepClone(publishedData);

  if (isEditMode) {
    try {
      const rawDraft = window.localStorage.getItem(DRAFT_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        if (parsed && typeof parsed === "object") {
          data = mergeDeep(publishedData, parsed);
        }
      }
    } catch {
      // Ignore malformed draft
    }
  }

  function applyContent(sourceData, options = {}) {
    const cfg = sourceData || data;
    const skipScrubbed = options.skipScrubbed !== false;

    if (cfg.meta) {
      if (cfg.meta.title) document.title = cfg.meta.title;
      if (cfg.meta.description) {
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc) metaDesc.setAttribute("content", cfg.meta.description);
      }
    }

    if (cfg.hero) {
      const h1 = document.getElementById("hero-title");
      if (h1) {
        const words = [cfg.hero.titleLine1, cfg.hero.titleLine2, cfg.hero.titleLine3Outline, cfg.hero.titleLine3Serif]
          .filter(Boolean)
          .join(" ");
        h1.setAttribute("aria-label", words);
      }
    }

    document.querySelectorAll("[data-edit]").forEach((el) => {
      if (skipScrubbed && el.hasAttribute("data-word-scrub") && el.querySelector(".scrub-word")) {
        return;
      }
      const path = el.getAttribute("data-edit");
      const val = getByPath(cfg, path);
      if (val == null) return;
      const strVal = String(val);
      if (document.activeElement !== el && el.textContent !== strVal) {
        el.textContent = strVal;
      }
      if (el.classList.contains("cta-roll")) {
        el.setAttribute("data-text", strVal);
      }
    });

    document.querySelectorAll("[data-edit-marquee]").forEach((track) => {
      const path = track.getAttribute("data-edit-marquee");
      const val = getByPath(cfg, path);
      if (val == null) return;
      const strVal = String(val);
      track.querySelectorAll("span").forEach((span) => {
        if (span.textContent !== strVal) span.textContent = strVal;
      });
    });

    document.querySelectorAll("[data-edit-list]").forEach((listEl) => {
      const path = listEl.getAttribute("data-edit-list");
      const items = getByPath(cfg, path);
      if (!Array.isArray(items)) return;
      listEl.replaceChildren();
      items.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = String(item);
        listEl.append(li);
      });
    });

    document.querySelectorAll("[data-edit-href]").forEach((el) => {
      const path = el.getAttribute("data-edit-href");
      const val = getByPath(cfg, path);
      if (val != null) {
        el.setAttribute("href", String(val));
      }
    });

    document.querySelectorAll("[data-edit-mailto]").forEach((el) => {
      const path = el.getAttribute("data-edit-mailto");
      const val = getByPath(cfg, path);
      if (val == null) return;
      const email = String(val).trim();
      el.setAttribute("href", `mailto:${email}`);
      if (el.classList.contains("mobile-drawer-mail")) {
        el.textContent = `${email} ↗`;
      }
    });

    document.querySelectorAll("[data-edit-cv-href]").forEach((el) => {
      const cvCfg = cfg.cv || {};
      el.setAttribute("href", String(cvCfg.file || "assets/cv.pdf"));
      el.setAttribute("download", String(cvCfg.downloadName || "Gard-Hoyem-CV.pdf"));
    });

    document.querySelectorAll("[data-edit-stat]").forEach((el) => {
      const path = el.getAttribute("data-edit-stat");
      const stat = getByPath(cfg, path);
      if (!stat || typeof stat !== "object") return;
      el.setAttribute("data-cine-count", String(stat.count ?? 0));
      if (stat.decimals) el.setAttribute("data-cine-dec", String(stat.decimals));
      else el.removeAttribute("data-cine-dec");
      if (stat.separator) el.setAttribute("data-cine-sep", String(stat.separator));
      else el.removeAttribute("data-cine-sep");
      el.setAttribute("data-cine-suffix", String(stat.suffix ?? ""));

      const formatted = formatStatValue(stat.count, stat.decimals, stat.separator, stat.suffix);
      el.textContent = formatted;

      const scene = el.closest(".stat-scene");
      const ghost = scene ? scene.querySelector(".stat-ghost-echo") : null;
      if (ghost) ghost.textContent = formatted.toUpperCase();
    });

    document.querySelectorAll("[data-edit-substat]").forEach((el) => {
      const path = el.getAttribute("data-edit-substat");
      const stat = getByPath(cfg, path);
      if (!stat || typeof stat !== "object") return;
      el.setAttribute("data-cine-count", String(stat.subCount ?? 0));
      if (stat.subSeparator) el.setAttribute("data-cine-sep", String(stat.subSeparator));
      else el.removeAttribute("data-cine-sep");
      el.setAttribute("data-cine-suffix", String(stat.subSuffix ?? ""));
      el.textContent = formatStatValue(stat.subCount, 0, stat.subSeparator, stat.subSuffix);
    });

    document.querySelectorAll("[data-edit-py]").forEach((el) => {
      const path = el.getAttribute("data-edit-py");
      const lines = getByPath(cfg, path);
      if (!Array.isArray(lines) || !lines.length) return;
      el.setAttribute("data-py-full", String(lines[0] || ">>> alder = 9"));
      el.setAttribute("data-py-2", String(lines[1] || lines[0] || ""));
      el.setAttribute("data-py-3", String(lines[2] || lines[0] || ""));
      if (!el.dataset.pyActive || el.dataset.pyActive === "0") {
        el.textContent = String(lines[0]);
      }
    });

    if (cfg.projects && cfg.projects.zero) {
      const wsUrl = cfg.projects.zero.workspaceUrl;
      const lightboxImg = document.getElementById("lightbox-img");
      if (lightboxImg && typeof wsUrl === "string" && /\.(webp|png|jpe?g|avif)$/i.test(wsUrl)) {
        lightboxImg.setAttribute("src", wsUrl);
      }
    }

    window.dispatchEvent(new CustomEvent("hoyem:content-updated", { detail: cfg }));
  }

  function serializeToContentJs(obj) {
    const target = obj || data;
    return [
      "/* ============================================================================",
      "   SENTRAL INNHOLDSFIL FOR HOYEM.DEV",
      "   ============================================================================",
      "   Her ligger alt synlig tekstinnhold, prosjekter, tall, statistikker og lenker.",
      "",
      "   TO ENKLE MÅTER Å REDIGERE PÅ:",
      "   1. I kodeeditoren: Endre verdiene under, lagre filen og last inn siden på nytt.",
      "   2. Visuelt i nettleseren (kun lokalt på localhost / file://): Åpne `?edit`",
      "      bak adressen eller trykk ⌘K -> \"Rediger tekstinnhold\" før du pusher",
      "      til GitHub. Da kan du klikke rett på teksten, bruke sidepanelet og",
      "      trykke «Lagre fil» eller «Last ned» for å oppdatere content.js.",
      "   ============================================================================ */",
      "",
      `window.SITE_CONTENT = ${JSON.stringify(target, null, 2)};`,
      ""
    ].join("\n");
  }

  let editorLoaded = false;
  let editorLoading = false;

  function openEditor() {
    if (!isLocalEnv) return;
    if (typeof window.__mountHoyemEditor === "function") {
      window.__mountHoyemEditor();
      return;
    }
    if (editorLoaded || editorLoading) return;
    editorLoading = true;

    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "css/content-editor.css";
    document.head.appendChild(css);

    const script = document.createElement("script");
    script.src = "scripts/content-editor.js";
    script.onload = () => {
      editorLoaded = true;
      editorLoading = false;
    };
    script.onerror = () => {
      editorLoading = false;
    };
    document.head.appendChild(script);
  }

  applyContent(data, { skipScrubbed: true });

  const publicApi = {
    isLocalEnv,
    isEditMode,
    get() {
      return data;
    },
    getByPath(path) {
      return getByPath(data, path);
    }
  };

  if (isLocalEnv) {
    Object.assign(publicApi, {
      draftKey: DRAFT_KEY,
      getPublished() {
        return deepClone(publishedData);
      },
      setPath(path, value) {
        setByPath(data, path, value);
      },
      replaceAll(nextObj) {
        data = mergeDeep(publishedData, nextObj);
        applyContent(data, { skipScrubbed: false });
        return data;
      },
      applyContent(options) {
        applyContent(data, options);
      },
      serializeToContentJs() {
        return serializeToContentJs(data);
      },
      openEditor
    });
  }

  window.__hoyemContent = publicApi;

  if (isEditMode) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", openEditor);
    } else {
      openEditor();
    }
  }
})();
