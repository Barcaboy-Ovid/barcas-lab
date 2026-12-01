# BARCAS Lab — research vision site

BARCAS (Building AI and Robotics for Construction Automation and Safety) is the independent research vision of Anto Ovid, a PhD researcher in Civil Engineering at North Carolina State University. It is not an institutional laboratory, and the site makes no claim of affiliation, funding, personnel or facilities.

Live site: https://barcaboy-ovid.github.io/barcas-lab/

## Build

Astro static site with a WebGL layer (three.js, MIT) loaded after first paint. Node 24.

```bash
npm ci
npm run build      # output in dist/
npm run preview
```

Deployment: GitHub Actions (`.github/workflows/deploy.yml`, manual trigger). In the repository settings, set Pages → Source to "GitHub Actions". `astro.config.mjs` uses `base: '/barcas-lab'`.

## Content

- `src/data/`: research programs, public project records, Crossref-verified publications and their relations, joined by ID in `src/data/index.js`, which fails the build on a broken or non-public reference.
- The brain is a metaphor for connected research programs, not a neurological model. The construction digital twin is a conceptual interface, not a deployed or validated system.
- Only peer-reviewed publications with a DOI are listed as published.

## Checks

- `node audit-content.mjs`: content rules (verified publications, project approval sources, station wording).
- `node qa-public-stations.mjs <preview-url>`: stations, themes, keyboard, no-WebGL fallback and axe.
- `node qa-links.mjs`: internal links and anchors.
- `node qa-private-output.mjs <strings.json>`: scans the built site for strings supplied outside the repository.

© Anto Ovid. Code may be reused with attribution; images, figures and recordings are not licensed for reuse.
