(() => {
  "use strict";

  const proto = window.location.protocol;
  const host = (window.location.hostname || "").toLowerCase();
  const isLocal =
    proto === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local");
  const api = window.__hoyemContent;
  if (!isLocal || !api || !api.isLocalEnv || typeof api.openEditor !== "function") return;

  const MULTILINE_PATHS = new Set([
    "meta.description",
    "hero.ingress",
    "facts.marquee",
    "projects.managetic.lead",
    "projects.managetic.sub",
    "projects.managetic.overviewLead",
    "projects.vortex.lead",
    "projects.vortex.overviewLead",
    "projects.zero.lead",
    "projects.zero.overviewLead",
    "projects.gesp.lead",
    "projects.gesp.sub",
    "projects.gesp.overviewLead",
    "projects.blobdle.lead",
    "projects.blobdle.overviewLead",
    "about.lead",
    "about.body",
    "moreAbout.intro",
    "moreAbout.cvCardText",
    "moreAbout.blocks.0.body",
    "moreAbout.blocks.1.body",
    "moreAbout.blocks.2.body",
    "checkpoint.leadAfter",
    "checkpoint.sub",
    "stats.satisfactory.caption",
    "stats.roblox.caption",
    "stats.minecraft.caption",
    "stats.youtube.caption",
    "stats.python.caption",
    "toybox.description",
    "contact.lead",
    "cv.summary",
    "cv.experience.0.summary"
  ]);

  const SCHEMA_GROUPS = [
    {
      id: "meta",
      title: "Sideinfo & Meny",
      open: false,
      fields: [
        { subhead: "Metainfo & Merke" },
        { path: "meta.title", label: "Sidetittel (nettleserfane)" },
        { path: "meta.description", label: "Meta-beskrivelse (SEO)", type: "textarea" },
        { path: "meta.brandName", label: "Merkenavn i toppmeny" },
        { path: "meta.curtainCorner", label: "Åpningsskjermlogo (øverst)" },
        { subhead: "Menypunkter" },
        { path: "nav.top", label: "Kapittel 0: Topp" },
        { path: "nav.projects", label: "Meny 1: Prosjekter" },
        { path: "nav.about", label: "Meny 2: Om meg" },
        { path: "nav.bonus", label: "Meny 3: Bonus" },
        { path: "nav.contact", label: "Meny 4: Kontakt" }
      ]
    },
    {
      id: "hero",
      title: "Hero",
      open: true,
      fields: [
        { path: "hero.eyebrow", label: "Topplinje (eyebrow)" },
        { path: "hero.titleLine1", label: "Overskrift linje 1" },
        { path: "hero.titleLine2", label: "Overskrift linje 2" },
        { path: "hero.titleLine3Outline", label: "Overskrift linje 3 (omriss)" },
        { path: "hero.titleLine3Serif", label: "Overskrift linje 3 (kursiv)" },
        { path: "hero.sticker", label: "Klistremerke" },
        { path: "hero.ingress", label: "Ingress", type: "textarea" },
        { path: "hero.primaryCta", label: "Hovedknapp" },
        { path: "hero.secondaryCta", label: "Sekundærlenke" },
        { path: "hero.cvCta", label: "CV-nedlastingslenke" }
      ]
    },
    {
      id: "facts",
      title: "Hurtigfakta",
      open: false,
      fields: [
        { path: "facts.marquee", label: "Rullende tekstbånd", type: "textarea" },
        { subhead: "Kort 01" },
        { path: "facts.items.0.value", label: "Tall / verdi" },
        { path: "facts.items.0.labelPrefix", label: "Tekst før kursiv" },
        { path: "facts.items.0.labelEmphasis", label: "Kursiv tekst" },
        { subhead: "Kort 02" },
        { path: "facts.items.1.value", label: "Tall / verdi" },
        { path: "facts.items.1.labelPrefix", label: "Tekst før kursiv" },
        { path: "facts.items.1.labelEmphasis", label: "Kursiv tekst" },
        { subhead: "Kort 03" },
        { path: "facts.items.2.value", label: "Tall / verdi" },
        { path: "facts.items.2.labelPrefix", label: "Tekst før kursiv" },
        { path: "facts.items.2.labelEmphasis", label: "Kursiv tekst" }
      ]
    },
    {
      id: "projects",
      title: "Prosjekter (01–05)",
      open: false,
      fields: [
        { subhead: "01 · Managetic" },
        { path: "projects.managetic.kicker", label: "Stikkord" },
        { path: "projects.managetic.title", label: "Prosjektnavn" },
        { path: "projects.managetic.lead", label: "Hovedtekst", type: "textarea" },
        { path: "projects.managetic.sub", label: "Undertekst", type: "textarea" },
        { path: "projects.managetic.tags.0", label: "Funksjonsknapp 1" },
        { path: "projects.managetic.tags.1", label: "Funksjonsknapp 2" },
        { path: "projects.managetic.tags.2", label: "Funksjonsknapp 3" },
        { path: "projects.managetic.ctaLabel", label: "Lenketekst" },
        { path: "projects.managetic.ctaUrl", label: "Lenke-URL" },
        { path: "projects.managetic.overviewLead", label: "Tekst i oversikt", type: "textarea" },

        { subhead: "02 · Vortex" },
        { path: "projects.vortex.kicker", label: "Stikkord" },
        { path: "projects.vortex.title", label: "Prosjektnavn" },
        { path: "projects.vortex.lead", label: "Hovedtekst", type: "textarea" },
        { path: "projects.vortex.ctaLabel", label: "Knappetekst" },
        { path: "projects.vortex.fileName", label: "Filnavn i koderute" },
        { path: "projects.vortex.badge", label: "Merke i koderute" },
        { path: "projects.vortex.overviewLead", label: "Tekst i oversikt", type: "textarea" },

        { subhead: "03 · Zero IDE" },
        { path: "projects.zero.kicker", label: "Stikkord" },
        { path: "projects.zero.title", label: "Prosjektnavn" },
        { path: "projects.zero.lead", label: "Hovedtekst", type: "textarea" },
        { path: "projects.zero.themeLabel", label: "Tema-etikett" },
        { path: "projects.zero.paletteCta", label: "Knapp: Palett" },
        { path: "projects.zero.workspaceCta", label: "Lenketekst: Bilde" },
        { path: "projects.zero.workspaceUrl", label: "Bildefil / URL" },
        { path: "projects.zero.windowTitle", label: "Vindustittel & lysboks" },
        { path: "projects.zero.zoomLabel", label: "Forstørr-knapp" },
        { path: "projects.zero.statusLeft", label: "Statuslinje venstre" },
        { path: "projects.zero.statusRight", label: "Statuslinje høyre" },
        { path: "projects.zero.overviewKicker", label: "Stikkord i oversikt" },
        { path: "projects.zero.overviewLead", label: "Tekst i oversikt", type: "textarea" },

        { subhead: "04 · gESP Zero" },
        { path: "projects.gesp.kicker", label: "Stikkord" },
        { path: "projects.gesp.title", label: "Prosjektnavn" },
        { path: "projects.gesp.lead", label: "Hovedtekst", type: "textarea" },
        { path: "projects.gesp.sub", label: "Undertekst", type: "textarea" },
        { path: "projects.gesp.sampleLabel", label: "OLED-etikett" },
        { path: "projects.gesp.screenSpec", label: "Skjermstørrelse" },
        { path: "projects.gesp.overviewLead", label: "Tekst i oversikt", type: "textarea" },

        { subhead: "05 · Blobdle" },
        { path: "projects.blobdle.kicker", label: "Stikkord" },
        { path: "projects.blobdle.title", label: "Prosjektnavn" },
        { path: "projects.blobdle.lead", label: "Hovedtekst", type: "textarea" },
        { path: "projects.blobdle.rollCta", label: "Knapp: Trill" },
        { path: "projects.blobdle.playCta", label: "Lenketekst" },
        { path: "projects.blobdle.playUrl", label: "Lenke-URL" },
        { path: "projects.blobdle.overviewLead", label: "Tekst i oversikt", type: "textarea" }
      ]
    },
    {
      id: "about",
      title: "Om meg & Tidslinje",
      open: false,
      fields: [
        { path: "about.titleMain", label: "Overskrift (første ord)" },
        { path: "about.titleEmphasis", label: "Overskrift (kursiv)" },
        { path: "about.lead", label: "Hovedavsnitt", type: "textarea" },
        { subhead: "Rema 1000-kort" },
        { path: "about.remaKicker", label: "Overtekst" },
        { path: "about.remaHeadline", label: "Tittel" },
        { path: "about.remaText", label: "Undertekst" },
        { path: "about.body", label: "Nedre avsnitt", type: "textarea" },
        { subhead: "Tidslinje" },
        { path: "about.timeline.0.kicker", label: "Punkt 1 · Tid" },
        { path: "about.timeline.0.text", label: "Punkt 1 · Tekst" },
        { path: "about.timeline.1.kicker", label: "Punkt 2 · Tid" },
        { path: "about.timeline.1.text", label: "Punkt 2 · Tekst" },
        { path: "about.timeline.2.kicker", label: "Punkt 3 · Tid" },
        { path: "about.timeline.2.text", label: "Punkt 3 · Tekst" },
        { path: "about.timeline.3.kicker", label: "Punkt 4 · Tid" },
        { path: "about.timeline.3.text", label: "Punkt 4 · Tekst" },
        { path: "about.timeline.3.actionLabel", label: "Punkt 4 · Knappetekst" },
        { path: "about.timeline.4.kicker", label: "Punkt 5 · Tid" },
        { path: "about.timeline.4.text", label: "Punkt 5 · Tekst" },
        { path: "about.timeline.4.actionLabel", label: "Punkt 5 · Lenketekst" }
      ]
    },
    {
      id: "moreAbout",
      title: "Mer om meg",
      open: false,
      fields: [
        { path: "moreAbout.kicker", label: "Overtekst" },
        { path: "moreAbout.titleMain", label: "Overskrift del 1" },
        { path: "moreAbout.titleEmphasis", label: "Overskrift del 2 (kursiv)" },
        { path: "moreAbout.intro", label: "Innledning", type: "textarea" },
        { subhead: "Tekstblokk 01" },
        { path: "moreAbout.blocks.0.num", label: "Nummer" },
        { path: "moreAbout.blocks.0.heading", label: "Overskrift" },
        { path: "moreAbout.blocks.0.body", label: "Tekst", type: "textarea" },
        { subhead: "Tekstblokk 02" },
        { path: "moreAbout.blocks.1.num", label: "Nummer" },
        { path: "moreAbout.blocks.1.heading", label: "Overskrift" },
        { path: "moreAbout.blocks.1.body", label: "Tekst", type: "textarea" },
        { subhead: "Tekstblokk 03" },
        { path: "moreAbout.blocks.2.num", label: "Nummer" },
        { path: "moreAbout.blocks.2.heading", label: "Overskrift" },
        { path: "moreAbout.blocks.2.body", label: "Tekst", type: "textarea" },
        { subhead: "Fokusområder (tags)" },
        { path: "moreAbout.focusLabel", label: "Etikett" },
        { path: "moreAbout.focusTags.0", label: "Tag 1" },
        { path: "moreAbout.focusTags.1", label: "Tag 2" },
        { path: "moreAbout.focusTags.2", label: "Tag 3" },
        { path: "moreAbout.focusTags.3", label: "Tag 4" },
        { path: "moreAbout.focusTags.4", label: "Tag 5" },
        { path: "moreAbout.focusTags.5", label: "Tag 6" },
        { subhead: "CV-kort" },
        { path: "moreAbout.cvCardKicker", label: "Kort-overtekst" },
        { path: "moreAbout.cvCardTitle", label: "Kort-overskrift" },
        { path: "moreAbout.cvCardText", label: "Kort-beskrivelse", type: "textarea" },
        { path: "moreAbout.cvDownloadLabel", label: "Last ned-knapp" },
        { path: "moreAbout.cvPreviewLabel", label: "Forhåndsvis-lenke" }
      ]
    },
    {
      id: "checkpoint",
      title: "Advarsel",
      open: false,
      fields: [
        { path: "checkpoint.stamp", label: "Stempel" },
        { path: "checkpoint.titleMain", label: "Overskrift del 1" },
        { path: "checkpoint.titleEmphasis", label: "Overskrift del 2 (kursiv)" },
        { path: "checkpoint.leadBefore", label: "Innledning før kursiv" },
        { path: "checkpoint.leadEmphasis", label: "Innledning (kursiv)" },
        { path: "checkpoint.leadAfter", label: "Innledning etter kursiv", type: "textarea" },
        { path: "checkpoint.sub", label: "Undertekst", type: "textarea" },
        { path: "checkpoint.primaryCta", label: "Hovedknapp" },
        { path: "checkpoint.secondaryCta", label: "Sekundærknapp" }
      ]
    },
    {
      id: "stats",
      title: "Statistikker (01–05)",
      open: false,
      fields: [
        { path: "stats.dateLabel", label: "Dato-stempel (øverst)" },
        { subhead: "01 · Satisfactory-mods" },
        { path: "stats.satisfactory.kicker", label: "Kategori" },
        { path: "stats.satisfactory.count", label: "Hovedtall", type: "number", step: "any" },
        { path: "stats.satisfactory.decimals", label: "Antall desimaler", type: "number", step: "1" },
        { path: "stats.satisfactory.suffix", label: "Suffiks (f.eks. M+)" },
        { path: "stats.satisfactory.unit", label: "Enhet" },
        { path: "stats.satisfactory.subCount", label: "Sidetall", type: "number", step: "1" },
        { path: "stats.satisfactory.subSeparator", label: "Tusenskille" },
        { path: "stats.satisfactory.subSuffix", label: "Sidesuffiks" },
        { path: "stats.satisfactory.subLabel", label: "Sideenhet" },
        { path: "stats.satisfactory.caption", label: "Fotnote", type: "textarea" },

        { subhead: "02 · Roblox" },
        { path: "stats.roblox.kicker", label: "Kategori" },
        { path: "stats.roblox.count", label: "Tall", type: "number", step: "any" },
        { path: "stats.roblox.suffix", label: "Suffiks" },
        { path: "stats.roblox.unit", label: "Enhet" },
        { path: "stats.roblox.caption", label: "Fotnote", type: "textarea" },

        { subhead: "03 · Minecraft-modpacks" },
        { path: "stats.minecraft.kicker", label: "Kategori" },
        { path: "stats.minecraft.count", label: "Tall", type: "number", step: "any" },
        { path: "stats.minecraft.suffix", label: "Suffiks" },
        { path: "stats.minecraft.unit", label: "Enhet" },
        { path: "stats.minecraft.caption", label: "Fotnote", type: "textarea" },

        { subhead: "04 · YouTube" },
        { path: "stats.youtube.kicker", label: "Kategori" },
        { path: "stats.youtube.count", label: "Hovedtall", type: "number", step: "any" },
        { path: "stats.youtube.suffix", label: "Suffiks" },
        { path: "stats.youtube.unit", label: "Enhet" },
        { path: "stats.youtube.subCount", label: "Abonnenter-tall", type: "number", step: "1" },
        { path: "stats.youtube.subSuffix", label: "Abonnenter-suffiks" },
        { path: "stats.youtube.subLabel", label: "Abonnenter-enhet" },
        { path: "stats.youtube.caption", label: "Fotnote", type: "textarea" },

        { subhead: "05 · Første Python-kurs" },
        { path: "stats.python.kicker", label: "Kategori" },
        { path: "stats.python.count", label: "Tall", type: "number", step: "any" },
        { path: "stats.python.unit", label: "Enhet" },
        { path: "stats.python.codeLines.0", label: "Kodelinje 1" },
        { path: "stats.python.codeLines.1", label: "Kodelinje 2" },
        { path: "stats.python.codeLines.2", label: "Kodelinje 3" },
        { path: "stats.python.caption", label: "Fotnote", type: "textarea" }
      ]
    },
    {
      id: "toybox",
      title: "Lekegrind",
      open: false,
      fields: [
        { path: "toybox.titleMain", label: "Overskrift del 1" },
        { path: "toybox.titleEmphasis", label: "Overskrift del 2 (kursiv)" },
        { path: "toybox.description", label: "Beskrivelse", type: "textarea" },
        { path: "toybox.modes.0", label: "Modus 1" },
        { path: "toybox.modes.1", label: "Modus 2" },
        { path: "toybox.modes.2", label: "Modus 3" },
        { path: "toybox.seedButton", label: "Frø-knapp" },
        { path: "toybox.hint", label: "Hint nederst i lerret" }
      ]
    },
    {
      id: "contact",
      title: "Kontakt & Bunntekst",
      open: false,
      fields: [
        { path: "contact.titleMain", label: "Overskrift linje 1" },
        { path: "contact.titleEmphasis", label: "Overskrift linje 2 (kursiv)" },
        { path: "contact.lead", label: "Beskrivelse", type: "textarea" },
        { path: "contact.email", label: "E-postadresse" },
        { path: "contact.copyButton", label: "Kopier-knapp" },
        { path: "contact.copiedButton", label: "Kopiert-tekst" },
        { path: "contact.copiedFeedback", label: "Bekreftelsestekst" },
        { path: "contact.githubLabel", label: "GitHub-lenketekst" },
        { path: "contact.githubUrl", label: "GitHub-URL" },
        { path: "contact.cvLabel", label: "CV-lenketekst i bunntekst" },
        { path: "contact.backToTop", label: "Tilbake til toppen" },
        { path: "contact.updated", label: "Oppdateringsdato" }
      ]
    },
    {
      id: "cv",
      title: "CV (PDF & forhåndsvisning)",
      open: false,
      fields: [
        { path: "cv.fullName", label: "Fullt navn" },
        { path: "cv.role", label: "Tittel / rolle" },
        { path: "cv.location", label: "Sted" },
        { path: "cv.age", label: "Alder" },
        { path: "cv.website", label: "Nettside" },
        { path: "cv.phone", label: "Telefon (valgfri)" },
        { path: "cv.linkedin", label: "LinkedIn-URL (valgfri)" },
        { path: "cv.summary", label: "Kort sammendrag", type: "textarea" },
        { subhead: "Arbeidserfaring" },
        { path: "cv.experience.0.role", label: "Stilling" },
        { path: "cv.experience.0.org", label: "Bedrift" },
        { path: "cv.experience.0.period", label: "Periode" },
        { path: "cv.experience.0.summary", label: "Beskrivelse", type: "textarea" },
        { path: "cv.footerNote", label: "Bunntekst i CV" }
      ]
    }
  ];

  let mounted = false;
  let fileHandle = null;
  let toastTimer = 0;
  let barEl = null;
  let drawerEl = null;
  let toastEl = null;
  let badgeEl = null;
  let toggleDrawerBtn = null;

  function flattenLeafPaths(obj, prefix = "", map = {}) {
    if (Array.isArray(obj)) {
      obj.forEach((v, i) => flattenLeafPaths(v, `${prefix}.${i}`, map));
    } else if (obj && typeof obj === "object") {
      Object.keys(obj).forEach((k) => flattenLeafPaths(obj[k], prefix ? `${prefix}.${k}` : k, map));
    } else {
      map[prefix] = obj;
    }
    return map;
  }

  function countChangedFields() {
    const pubMap = flattenLeafPaths(api.getPublished());
    const curMap = flattenLeafPaths(api.get());
    let changes = 0;
    Object.keys(pubMap).forEach((k) => {
      if (String(pubMap[k] ?? "") !== String(curMap[k] ?? "")) {
        changes += 1;
      }
    });
    return changes;
  }

  function saveDraft() {
    try {
      window.localStorage.setItem(api.draftKey, JSON.stringify(api.get()));
    } catch {
      // Ignore storage quota errors
    }
  }

  function updateBadge() {
    if (!badgeEl) return;
    const n = countChangedFields();
    badgeEl.textContent = n === 1 ? "1 endring" : `${n} endringer`;
    badgeEl.classList.toggle("has-changes", n > 0);
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 2600);
  }

  function syncFieldToDrawer(path, val) {
    if (!drawerEl) return;
    const input = drawerEl.querySelector(`[data-ed-field="${CSS.escape(path)}"]`);
    if (input && document.activeElement !== input) {
      input.value = val == null ? "" : String(val);
    }
  }

  function updateValue(path, val, { skipActiveInline = false } = {}) {
    api.setPath(path, val);
    saveDraft();
    api.applyContent({ skipScrubbed: !skipActiveInline });
    syncFieldToDrawer(path, val);
    updateBadge();
  }

  function unwrapScrubbedParagraphs() {
    document.querySelectorAll("[data-word-scrub][data-edit]").forEach((p) => {
      const path = p.getAttribute("data-edit");
      const val = api.getByPath(path);
      if (val != null) {
        p.textContent = String(val);
      }
      p.style.opacity = "1";
    });
  }

  function enableInlineEditing() {
    const editableMode = ("contentEditable" in document.documentElement) ? "plaintext-only" : "true";

    document.querySelectorAll("[data-edit]").forEach((el) => {
      try {
        el.contentEditable = editableMode;
      } catch {
        el.contentEditable = "true";
      }
      el.setAttribute("spellcheck", "false");

      if (el.dataset.edBound === "1") return;
      el.dataset.edBound = "1";

      el.addEventListener("input", () => {
        const path = el.getAttribute("data-edit");
        const text = (el.textContent || "").replace(/\r\n?/g, "\n");
        updateValue(path, text, { skipActiveInline: true });
      });

      el.addEventListener("keydown", (e) => {
        const path = el.getAttribute("data-edit");
        if (e.key === "Enter" && !MULTILINE_PATHS.has(path)) {
          e.preventDefault();
          el.blur();
        } else if (e.key === "Escape") {
          el.blur();
        }
      });

      el.addEventListener("paste", (e) => {
        if (el.contentEditable === "true" && e.clipboardData) {
          e.preventDefault();
          const plain = e.clipboardData.getData("text/plain");
          document.execCommand("insertText", false, plain);
        }
      });
    });
  }

  function bindNavigationBypass() {
    if (document.body.dataset.edNavBound === "1") return;
    document.body.dataset.edNavBound = "1";

    document.addEventListener("click", (e) => {
      if (!window.__hoyemEditorActive) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      // La redigeringsverktøy og rene navigeringskontroller fungere som normalt
      if (
        target.closest("#hoyem-editor-bar") ||
        target.closest("#hoyem-editor-drawer") ||
        target.closest(".gallery-hud") ||
        target.closest("#chapter-rail") ||
        target.closest(".mast-nav") ||
        target.closest(".cmd-dialog") ||
        target.closest(".media-lightbox") ||
        target.closest("#mobile-drawer")
      ) {
        return;
      }

      const statEl = target.closest("[data-edit-stat], [data-edit-substat]");
      if (statEl) {
        e.preventDefault();
        e.stopPropagation();
        const path = statEl.getAttribute("data-edit-stat") || statEl.getAttribute("data-edit-substat");
        const countPath = statEl.hasAttribute("data-edit-substat") ? `${path}.subCount` : `${path}.count`;
        openDrawerToField(countPath);
        return;
      }

      const editEl = target.closest("[data-edit]");
      if (editEl && target.closest("a, button")) {
        e.preventDefault();
        editEl.focus({ preventScroll: true });
      }
    }, true);
  }

  function buildDrawer() {
    drawerEl = document.createElement("aside");
    drawerEl.id = "hoyem-editor-drawer";
    drawerEl.className = "hoyem-editor-drawer";
    drawerEl.hidden = true;
    drawerEl.setAttribute("aria-label", "Rediger tekstinnhold");
    drawerEl.setAttribute("data-lenis-prevent", "");

    const head = document.createElement("div");
    head.className = "hoyem-drawer-head";
    head.innerHTML = `
      <div>
        <h2>Tekstinnhold</h2>
        <p class="hoyem-drawer-sub">Alle endringer vises umiddelbart på siden. Lagre eller last ned <code>content.js</code> når du er ferdig.</p>
      </div>
      <button type="button" class="hoyem-ed-btn" id="hoyem-ed-close-drawer" aria-label="Lukk sidepanel">Lukk ✕</button>
    `;

    const searchWrap = document.createElement("div");
    searchWrap.className = "hoyem-drawer-search-wrap";
    searchWrap.innerHTML = `<input id="hoyem-ed-search" class="hoyem-drawer-search" type="search" placeholder="Søk etter tekst, felt eller URL …" autocomplete="off">`;

    const body = document.createElement("div");
    body.className = "hoyem-drawer-body";

    SCHEMA_GROUPS.forEach((group) => {
      const details = document.createElement("details");
      details.className = "hoyem-ed-group";
      details.dataset.edGroup = group.id;
      if (group.open) details.open = true;

      const summary = document.createElement("summary");
      summary.textContent = group.title;
      details.append(summary);

      const fieldsWrap = document.createElement("div");
      fieldsWrap.className = "hoyem-ed-fields";

      group.fields.forEach((f) => {
        if (f.subhead) {
          const sh = document.createElement("div");
          sh.className = "hoyem-ed-subhead";
          sh.textContent = f.subhead;
          fieldsWrap.append(sh);
          return;
        }

        const wrap = document.createElement("div");
        wrap.className = "hoyem-ed-field";
        wrap.dataset.searchText = `${group.title} ${f.label} ${f.path}`.toLowerCase();

        const id = `ed-${f.path.replace(/[^a-z0-9]/gi, "-")}`;
        const label = document.createElement("label");
        label.setAttribute("for", id);
        label.innerHTML = `<span>${f.label}</span><code>${f.path}</code>`;

        const control = document.createElement(f.type === "textarea" ? "textarea" : "input");
        control.id = id;
        control.setAttribute("data-ed-field", f.path);
        if (f.type === "textarea") {
          control.rows = 2;
        } else {
          control.type = f.type || "text";
          if (f.step) control.step = f.step;
        }
        const curVal = api.getByPath(f.path);
        control.value = curVal == null ? "" : String(curVal);

        control.addEventListener("input", () => {
          let nextVal = control.value;
          if (f.type === "number") {
            const parsed = parseFloat(nextVal);
            nextVal = Number.isFinite(parsed) ? parsed : 0;
          }
          updateValue(f.path, nextVal);
          enableInlineEditing();
        });

        wrap.append(label, control);
        fieldsWrap.append(wrap);
      });

      details.append(fieldsWrap);
      body.append(details);
    });

    drawerEl.append(head, searchWrap, body);
    document.body.append(drawerEl);

    drawerEl.querySelector("#hoyem-ed-close-drawer").addEventListener("click", () => setDrawerOpen(false));

    const searchInput = drawerEl.querySelector("#hoyem-ed-search");
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      drawerEl.querySelectorAll(".hoyem-ed-group").forEach((groupEl) => {
        let visibleCount = 0;
        groupEl.querySelectorAll(".hoyem-ed-field").forEach((fieldEl) => {
          const val = (fieldEl.querySelector("input, textarea")?.value || "").toLowerCase();
          const match = !q || fieldEl.dataset.searchText.includes(q) || val.includes(q);
          fieldEl.hidden = !match;
          if (match) visibleCount += 1;
        });
        groupEl.querySelectorAll(".hoyem-ed-subhead").forEach((sh) => {
          sh.hidden = Boolean(q);
        });
        groupEl.hidden = visibleCount === 0;
        if (q && visibleCount > 0) groupEl.open = true;
      });
    });
  }

  function setDrawerOpen(open) {
    if (!drawerEl) return;
    drawerEl.hidden = !open;
    if (toggleDrawerBtn) {
      toggleDrawerBtn.classList.toggle("is-active", open);
      toggleDrawerBtn.setAttribute("aria-pressed", open ? "true" : "false");
    }
  }

  function openDrawerToField(path) {
    setDrawerOpen(true);
    if (!drawerEl) return;
    const field = drawerEl.querySelector(`[data-ed-field="${CSS.escape(path)}"]`);
    if (!field) return;
    const group = field.closest(".hoyem-ed-group");
    if (group) group.open = true;
    field.scrollIntoView({ block: "center", behavior: "smooth" });
    field.focus();
  }

  function downloadContentJs() {
    const src = api.serializeToContentJs();
    const blob = new Blob([src], { type: "text/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "content.js";
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Lastet ned content.js ✓");
  }

  async function saveDirectFile() {
    if (typeof window.showSaveFilePicker !== "function") {
      downloadContentJs();
      return;
    }
    try {
      if (!fileHandle) {
        fileHandle = await window.showSaveFilePicker({
          suggestedName: "content.js",
          types: [{ description: "JavaScript", accept: { "text/javascript": [".js"] } }]
        });
      }
      const writable = await fileHandle.createWritable();
      await writable.write(api.serializeToContentJs());
      await writable.close();
      showToast("Lagret direkte til content.js ✓");
    } catch (err) {
      if (err && err.name === "AbortError") return;
      fileHandle = null;
      downloadContentJs();
    }
  }

  async function copyContentJs() {
    const src = api.serializeToContentJs();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(src);
        showToast("Kopierte content.js til utklippstavlen ✓");
        return;
      }
    } catch {
      // Fallback below
    }
    downloadContentJs();
  }

  function resetDraft() {
    try {
      window.localStorage.removeItem(api.draftKey);
    } catch {
      // Ignore
    }
    api.replaceAll(api.getPublished());
    unwrapScrubbedParagraphs();
    enableInlineEditing();
    if (drawerEl) {
      drawerEl.querySelectorAll("[data-ed-field]").forEach((input) => {
        const val = api.getByPath(input.getAttribute("data-ed-field"));
        input.value = val == null ? "" : String(val);
      });
    }
    updateBadge();
    showToast("Tilbakestilte alle endringer");
  }

  function exitEditor() {
    const url = new URL(window.location.href);
    url.searchParams.delete("edit");
    window.location.href = url.toString();
  }

  function buildBar() {
    toastEl = document.createElement("div");
    toastEl.id = "hoyem-ed-toast";
    toastEl.className = "hoyem-ed-toast";
    toastEl.setAttribute("role", "status");
    toastEl.setAttribute("aria-live", "polite");

    barEl = document.createElement("div");
    barEl.id = "hoyem-editor-bar";
    barEl.className = "hoyem-editor-bar";

    const canPickFile = typeof window.showSaveFilePicker === "function";

    barEl.innerHTML = `
      <div class="hoyem-ed-status">
        <span class="hoyem-ed-dot" aria-hidden="true"></span>
        <span class="hoyem-ed-title">Redigerer tekst</span>
        <span class="hoyem-ed-badge" id="hoyem-ed-badge">0 endringer</span>
      </div>
      <div class="hoyem-ed-actions">
        <button type="button" class="hoyem-ed-btn" id="hoyem-ed-toggle-drawer" aria-pressed="false">Skjema</button>
        ${canPickFile ? '<button type="button" class="hoyem-ed-btn is-primary" id="hoyem-ed-save-file" title="Lagre direkte til content.js (⌘S)">Lagre fil</button>' : ""}
        <button type="button" class="hoyem-ed-btn ${canPickFile ? "" : "is-primary"}" id="hoyem-ed-download">Last ned</button>
        <button type="button" class="hoyem-ed-btn" id="hoyem-ed-copy">Kopier</button>
        <button type="button" class="hoyem-ed-btn is-ghost" id="hoyem-ed-reset">Tilbakestill</button>
        <button type="button" class="hoyem-ed-btn is-ghost" id="hoyem-ed-exit">Avslutt</button>
      </div>
    `;

    document.body.append(toastEl, barEl);
    badgeEl = barEl.querySelector("#hoyem-ed-badge");
    toggleDrawerBtn = barEl.querySelector("#hoyem-ed-toggle-drawer");

    toggleDrawerBtn.addEventListener("click", () => {
      setDrawerOpen(drawerEl.hidden);
    });
    const saveBtn = barEl.querySelector("#hoyem-ed-save-file");
    if (saveBtn) saveBtn.addEventListener("click", saveDirectFile);
    barEl.querySelector("#hoyem-ed-download").addEventListener("click", downloadContentJs);
    barEl.querySelector("#hoyem-ed-copy").addEventListener("click", copyContentJs);
    barEl.querySelector("#hoyem-ed-reset").addEventListener("click", resetDraft);
    barEl.querySelector("#hoyem-ed-exit").addEventListener("click", exitEditor);
  }

  function mountEditor() {
    if (mounted) {
      setDrawerOpen(drawerEl.hidden);
      return;
    }
    mounted = true;
    window.__hoyemEditorActive = true;
    document.body.classList.add("is-editing");

    const url = new URL(window.location.href);
    if (!url.searchParams.has("edit")) {
      url.searchParams.set("edit", "");
      window.history.replaceState({}, "", url.toString().replace("edit=", "edit"));
    }

    unwrapScrubbedParagraphs();
    api.applyContent({ skipScrubbed: false });
    enableInlineEditing();
    bindNavigationBypass();
    buildDrawer();
    buildBar();
    updateBadge();

    window.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveDirectFile();
      }
    });
  }

  window.__mountHoyemEditor = mountEditor;
  mountEditor();
})();
