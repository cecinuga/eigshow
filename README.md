# eigshow

![eigshow — a scope for linear maps](docs/screenshot.png)

**eigshow** is an interactive, real-time visualizer for the eigenvectors, eigenvalues, and singular value decomposition (SVD) of 2×2 matrices. Drag a probe vector `x` around the unit circle and watch the response `Ax` — when the two arrows lock in parallel, you've found an eigenvector, and the readout shows the eigenvalue live via the Rayleigh quotient.

**Live demo:** https://eigshow-app.web.app

## Features

- **Eig mode** — hunt for eigenvectors by steering `x` on the unit circle; a lock badge fires the eigenvalue the instant `x` and `Ax` align.
- **SVD mode** — see the unit circle mapped to its image ellipse, with the orthonormal input frame `v₁, v₂` and principal semi-axes `σ₁u₁, σ₂u₂`.
- **Live matrix editor** with six presets (symmetric, shear, rotation, near-singular, stretch, reflection).
- **Readout panel** — determinant, trace, eigenvalues, singular values, and condition number κ = σ₁/σ₂, with a plain-language note on conditioning.
- **Sweep** — auto-rotate the probe, slowing down near eigen-alignment so the lock is easy to see.
- **Reveal eigenvector axes** — overlay the true eigenvector directions as dashed guides.

## Tech stack

- [Astro](https://astro.build) (static site) + [React](https://react.dev) island for the interactive scope
- TypeScript, Canvas 2D for rendering
- Deployed on [Firebase Hosting](https://firebase.google.com/products/hosting)

## Getting started

```bash
npm install
npm run dev       # http://localhost:4321
```

| Command | Action |
| --- | --- |
| `npm run dev` | Start the local dev server |
| `npm run build` | Build the static site to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run deploy` | Build-agnostic Firebase deploy (run `npm run build` first) |

## Deploy

```bash
npm run build
firebase deploy --only hosting
```

## Project structure

```
src/
  components/EigShow.tsx   # interactive scope (canvas + controls)
  lib/linalg.ts             # eigenvalue / SVD math for 2x2 matrices
  styles/eigshow.css        # scope styling
  pages/index.astro         # page shell, meta tags, SEO
public/                     # static assets (favicon, robots.txt, sitemap.xml)
```

## License

MIT
