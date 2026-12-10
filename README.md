# Hoyem

*Min personlige hjemmeside.*

## Redigere tekstinnhold på porteføljen

Alt synlig tekstinnhold, prosjekter, tall, statistikker og lenker på forsiden styres fra én sentral fil: [`content.js`](content.js).

Det finnes to måter å oppdatere teksten på:

1. **Direkte i kodeeditoren:** Åpne `content.js`, endre ønsket tekst, tall eller lenke i `window.SITE_CONTENT`, og lagre filen. Ingen byggesteg trengs.
2. **Visuelt lokalt i nettleseren (`?edit`):**
   - **Kun tilgjengelig lokalt** (`localhost`, `127.0.0.1`, `file://`, `*.local`) før du pusher til GitHub. På produksjonsdomenet er `?edit` og redigering i `⌘K` automatisk deaktivert.
   - Legg til `?edit` bak adressen (f.eks. `http://localhost:3000/?edit` eller `index.html?edit`) eller trykk `⌘K` → **«Rediger tekstinnhold»**.
   - Klikk rett på overskrifter, avsnitt, prosjekter eller knapper for å redigere direkte i nettleseren, eller trykk **«Skjema»** nederst for et ryddig sidepanel med søk og alle felt (inkludert statistikk-tall, lenker og meta-tekst).
   - Endringer lagres fortløpende som lokalt utkast i nettleseren under redigering.
   - Trykk **«Lagre fil»** (`⌘S` / `Ctrl+S`) for å overskrive `content.js` direkte (støttes i Chromium-baserte nettlesere), eller bruk **«Last ned»** / **«Kopier»** for å oppdatere `content.js`.

## Nedlastbar CV (`assets/cv.pdf` & `cv.html`)

- Direkte nedlastbar PDF ligger i [`assets/cv.pdf`](assets/cv.pdf) og lastes ned fra heroen, `#mer-om-meg`, bunnteksten og `⌘K`.
- [`cv.html`](cv.html) henter innhold automatisk fra `content.js` og kan åpnes i nettleseren for å forhåndsvise eller lagre en ny versjon av `assets/cv.pdf` via **Skriv ut / Lagre ny PDF**.

krigros

[hoyem.dev](https://hoyem.dev/)

[https://hd.hoyem.dev](https://hd.hoyem.dev)

## CSS framework

- Reusable framework file: `css/hoyem-framework.css`
- Framework page styling: `css/framework-page.css`
- Site stylesheet entrypoint: `css/style.css`
- Site page: `framework/index.html` at `/framework/`

The framework uses `hf-` prefixed classes and pulls its palette, typography, spacing, and chrome directly from the current site design. The main site stylesheet now imports that framework first, then layers page-specific rules on top.

## Flashcards

- Interactive page: `flashcards/index.html` at `/flashcards/`
- Page styling: `css/flashcards.css`
- Card content and controls: `scripts/flashcards.js`

The deck contains 18 Norwegian cards about arithmetic and geometric sequences and series. It supports click-to-flip, previous/next controls, shuffling, and keyboard navigation.

## Omni wiki editing

Wiki entry text lives in JSON so the visible pages can be customized without editing the HTML.

- Individual page bodies and archive card text: `subdomains/wiki-omni/pages/*.json`
- Archive order, categories, paths, and search keywords: `subdomains/wiki-omni/contentpages.json`
- Shared wiki renderer: `scripts/wiki-omni.js`

For a normal article page, edit these fields in the matching page JSON:

```json
{
  "title": "Characters",
  "summary": "Short text shown near the title.",
  "intro": "Opening paragraph for the page.",
  "facts": ["Quick note one.", "Quick note two."],
  "sections": [
    {
      "heading": "Ali",
      "paragraphs": ["Write your own paragraph here."],
      "items": ["Optional bullet point."]
    }
  ]
}
```

For the keybinds page, use `shortcutGroups` for control rows and `sections` for regular notes below them. Optional fields include `tags`, `image`, `imageAlt`, `showImage`, and explicit section `id` values.

Wiki pages can also define `aliases`. The renderer uses each page title and its aliases to automatically link matching plain-text terms in other wiki pages. For example, adding `"aliases": ["The Camp"]` to `the-camp.json` makes mentions of `The Camp` link to that entry unless the reader is already on that page.
