# TechWorld

TechWorld is a responsive technology storefront demo built with React, TypeScript, and Vite.

## Run locally

```sh
npm ci
npm run dev
```

Create a production build with `npm run build`.

## GitHub Pages

The included GitHub Actions workflow builds and deploys the site to GitHub Pages when changes are pushed to `main`. It also creates a `404.html` fallback so client-side routes continue to work on direct visits. The Vite base path is derived from the GitHub repository name.

Catalog data and shopping flows are frontend demos. Checkout, contact delivery, newsletter enrollment, and live chat are not connected to backend services.
