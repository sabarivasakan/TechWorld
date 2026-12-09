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
- **Recommendations rail** — dummy placeholder recommendations ready for future
  low-stock and out-of-stock alerts (not live AI analysis).
- **Riko (Admin Assistant)** — a dedicated admin-only chat panel with its own
  Riko emblem that answers questions about the catalogue, stock quantities,
  daily sales reports, financial goal progress, orders, and customer feedback,
  and stages validated product additions/updates with confirmation.

The console is API-driven. Set `VITE_ADMIN_API_URL` to point it at a cloud API;
when it is empty it uses the local FastAPI backend. The local assistant uses
store data and contains a clearly marked cloud AI integration point in
`backend/app/routers/admin.py`.

## Build

Create a production build with `npm run build`.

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

The catalogue contains 48 sample products, including laptops across multiple
brands and an expanded accessories range. Prices are illustrative Indian rupee
amounts for this demo, not current retail offers.
