# TechWorld

TechWorld is a responsive technology storefront built with React, TypeScript, Vite,
FastAPI and SQLite.

Visitors can browse, search, save a wishlist and fill a cart without an account.
Signing in is only required when they place an order.

## Run locally

Start the Python backend first (one terminal):

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Then start the frontend (second terminal, from the project root):

```sh
npm ci
npm run dev
```

Open <http://localhost:5173>. The API runs at <http://127.0.0.1:8000> and its
interactive documentation is at <http://127.0.0.1:8000/docs>.

The SQLite database is created automatically at `backend/data/techworld.db`.
See `backend/README.md` for the folder map, database tables, API routes and
beginner notes.

## Environment

The frontend uses `http://127.0.0.1:8000` by default. To point it at another
backend, create a `.env` file in the project root:

```sh
VITE_API_URL=http://127.0.0.1:8000
VITE_ADMIN_API_URL=            # optional: point the admin console at a cloud API
```

Restart `npm run dev` after changing it.

## Pages and flows

| Route | Purpose |
| --- | --- |
| `/login` | Sign in or create an account |
| `/account` | Profile and order history (login required) |
| `/checkout` | Place an order (login required) |
| `/cart` | Guest-friendly cart; checkout asks for sign-in |
| `/product/:slug` | Product page with public customer comments |
| `/admin/login` | Hidden admin console sign-in |
| `/admin` | Admin dashboard (overview, products, customers, orders, comments) |

The header has a **Sign in** button. Logged-in visitors see their first name
and can open `/account`.

### Comments

Product pages show a comment thread. Reading is public; posting requires a
customer login. Every comment also stores the browser's session id (a random
`sess-…` value kept in `sessionStorage`), so the admin can tell two visits
apart even when they share an account. Customers can delete their own
comments.

### Admin console

The admin console lives at `/admin` and is deliberately not linked from the
public storefront. Admin credentials are configured on the API server and are
never bundled into the website.

It has its own session (`adm-…`), separate from customer logins, and covers:

- **Overview** — revenue, orders, customers and stock alerts, a 7-day sales
  chart, top products and recent orders.
- **Products** — change price, stock quantity, and stock status, toggle featured,
  add products, and archive (remove) products without breaking old orders.
- **Customers** — ban or unban accounts, or delete a customer and their data.
- **Orders** — every order with customer, address, line items, and demo
  fulfillment controls (**Accepted → Shipped → Out for delivery → Delivered**
  plus optional demo arrival estimate).
- **Comments** — read and delete comments, including the browser session id.
- **Recommendations rail** — store-rule inventory & sales insights (`GET /api/admin/suggestions`).
- **Riko (Admin Assistant)** — a dedicated admin-only voice-enabled operations
  workspace (`POST /api/admin/assistant`, `POST /api/admin/assistant/confirm`)
  that checks stock, daily sales reports, financial goal progress, and customer
  feedback, extracts verified specifications from admin-provided product URLs
  (`source_url`, SKU/MPN, specs, and missing fields), supports browser voice
  dictation with `gemini-3.5-transcribe` fallback (`POST /api/admin/transcribe-audio`),
  and requires explicit confirmation before applying any change.

The console is API-driven. Set `VITE_ADMIN_API_URL` to point it at a cloud API;
when it is empty it uses the local FastAPI backend. The local assistant uses
store data and contains a clearly marked cloud AI integration point in
`backend/app/routers/admin.py`.

## Build

Create a production build with `npm run build`.

## Full-Stack Vercel Deployment

TechWorld deploys both the Vite/React storefront and the Python FastAPI backend together as one Vercel project (`vercel.json` + `api/index.py` + root `requirements.txt`):

- **Routing**: `/api/*` requests rewrite to the Python Serverless Function (`api/index.py`, exporting `backend/app/main.py` plus `/api/health`), while all other routes rewrite to `/index.html` for SPA client routing.
- **Same-origin API**: When `VITE_API_URL` is unset in non-localhost browser origins (`src/lib/api.ts`), the frontend calls `/api/*` on the same Vercel deployment domain.
- **Persistent State (`backend/app/db_sync.py`)**: Vercel Serverless Functions seed `/tmp/techworld.db` and synchronize mutations (`users`, `orders`, `products`, `comments`, uploaded `media_assets`, and `sessions`) to a private Vercel Blob store via `BLOB_READ_WRITE_TOKEN`, paired with HMAC-SHA256 session tokens (`TECHWORLD_AUTH_SECRET`).
- **Lightweight RAG (`backend/data/rag_vectors.sqlite`)**: `backend/app/services/rag/store.py` uses ChromaDB locally and switches transparently to the pre-embedded SQLite cosine-similarity snapshot when `chromadb` is omitted in serverless `requirements.txt`.
- **Required Vercel Environment Variables**: `GEMINI_API_KEY`, `GEMINI_MODEL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `TECHWORLD_AUTH_SECRET`, and `BLOB_READ_WRITE_TOKEN` (auto-linked from private Vercel Blob storage).

## GitHub Pages

The included GitHub Actions workflow builds and deploys the static site to
GitHub Pages when changes are pushed to `main`. It also creates a `404.html`
fallback so client-side routes continue to work on direct visits. The Vite
base path is derived from the GitHub repository name.

The Python API is a separate service and is not deployed by the GitHub Pages
workflow. Run it locally or host it separately, then set `VITE_API_URL` before
building. Both the storefront advisor (`POST /api/user/chat`) and Riko
(`POST /api/admin/assistant`) are served by the FastAPI backend; configure
`GEMINI_API_KEY` in the backend environment for live Gemini responses (otherwise
both fall back gracefully to deterministic SQLite-grounded responses). You can
still point `VITE_CHAT_API_URL` to a standalone `chatbot.py` process if needed.
Contact delivery and newsletter enrollment are not connected to backend services.

Orders, fulfillment progress timelines, arrival estimates, and sales charts use
local demonstration records only. There is no payment provider or live carrier
tracking connected to this project.

The catalogue contains 72 items across 10 categories (28 laptop/gaming SKUs across Apple, ASUS,
Lenovo, Dell, HP, Acer, MSI, Samsung, Microsoft, and LG, plus monitors and desk
gear) audited against official Indian manufacturer stores, Flipkart, and
Reliance Digital on December 9, 2026 across 72 hardware items (spanning 4 paginated `/shop` pages of 18 products each across laptops, gaming laptops, desktops, monitors, keyboards, mice, headphones, storage, laptop accessories, and technical gadgets). Models unavailable direct in India
(such as Razer Blade 14) or sold via dealers/indicative listings are disclosed
transparently alongside official product links, documentation specs (`docsUrl`), local baseline JPEG images (`/products/*.jpg`), and editorial summaries rather than
fabricated buyer reviews. Note that TechWorld remains a student internship
demonstration storefront with local SQLite sandbox data—no real retail orders,
payment processing, courier shipping, or warranties are fulfilled.

### Storefront updates

- **Primary navigation**: Direct 4-link header (`Home`, `Shop`, `About`, `Contact`) with zero hover dropdown popups and tap-based mobile navigation.
- **Catalogue schema & migration**: `backend/app/india_catalog.py` applies idempotent catalog upgrades (`india_catalog_v2_72`) adding `metadata_json` (`priceStatus`, `verifiedDate`, `sourceUrl`, `docsUrl`, `insight`) across all 72 official products while preserving existing orders and removing early placeholder assets.
- **Local cross-browser image setup**: All 72 product photos and hero images are downloaded locally as standard 8-bit baseline sRGB JPEGs under `public/products/*.jpg` and `public/media/hero-showcase.jpg`, resolved via `assetUrl()` (`import.meta.env.BASE_URL`) with explicit container sizing rules to prevent Safari/WebKit or subpath rendering failures.
- **Customer chatbot (Rioto)**: Connects via `POST /api/user/chat` and `/api/user/chat/context`, asks a concise purpose-first clarifying question on broad category requests (such as distinguishing everyday vs. gaming mice), keeps replies sharp and well-punctuated with crisp paragraph breaks, strips raw Markdown/JSON markers in `src/components/ui/Chatbot.tsx`, and displays matched products as visual cards with INR pricing and product links.
- **Demo product reviews**: `backend/app/product_reviews.py` seeds 5 to 8 product-specific demo reviews per SKU grounded in official specs and tradeoffs (`comments` table), clearly labeled in `ProductComments.tsx` as sample demo reviews alongside signed-in session notes.
- **RAG knowledge base**: `backend/app/services/rag/` indexes the catalogue, demo reviews, project docs and `backend/data/knowledge/store_faq.md` into a local ChromaDB collection using Gemini Embedding 2 (`gemini-embedding-2`, falling back to `gemini-embedding-001`). Build it with `cd backend && python ingest_rag.py --rebuild`, then query `GET /api/rag/status`, `POST /api/rag/search` or `POST /api/rag/ask` for answers with citations.
- **Admin AI (Riko) product workflow, model routing, and voice dictation**:
  - `backend/app/services/ai_client.py` configures separate `GEMINI_ROUTINE_MODELS` (default `gemini-3.5-flash-lite,gemini-3.1-flash-lite`) and `GEMINI_COMPLEX_MODELS` (`gemini-3.6-flash,gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`) pools, excluding non-text/deprecated endpoints and switching at most once per model per request without duplicating tool proposals.
  - `ProductCreateRequest` and `ProductUpdateRequest` accept structured `specs`, `sku_mpn`, `source_url`, `verified_date`, `missing_fields`, and manual `image_url` (`POST /api/admin/upload-image` converts uploaded files locally to `public/products/*.jpg`; automated remote image downloading/scraping is disabled). Riko reads admin-supplied URLs via `backend/app/services/source_fetch.py` with SSRF blocking on DNS and redirect hops, 1.5 MB / 10s caps, and explicit unknown-field disclosure.
  - `src/components/admin/AdminChat.tsx` includes a voice-first **Speak** button using browser Web Speech Recognition (plus an admin-protected `gemini-3.5-transcribe` fallback endpoint at `POST /api/admin/transcribe-audio` respecting 3 RPM / 10K TPM / 25 RPD estimates), putting transcripts into the composer without skipping Riko's confirmation gate.
