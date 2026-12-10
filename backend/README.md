# TechWorld Python backend

A small, beginner-friendly **FastAPI + SQLite** backend for the TechWorld
storefront. It stores accounts, login sessions, the product catalogue and
orders in one local database file.

The React site still works without the backend for browsing. The backend is
needed for **signing in**, comments, the admin console and demo order records.

---

## 1. What is in this folder?

```text
backend/
├── app/
│   ├── main.py            # creates the FastAPI app and connects the routers
│   ├── database.py        # SQLite connection, tables and catalogue seeding
│   ├── security.py        # password hashing and session tokens
│   ├── schemas.py         # Pydantic models (the shape of request/response data)
│   ├── dependencies.py    # "who is logged in?" helper
│   ├── seed_data.json     # base demo products and categories
│   ├── services/
│   │   ├── ai_client.py   # Gemini client used by the chatbots
│   │   └── rag/           # RAG: chunk, embed, store and search knowledge
│   └── routers/
│       ├── auth.py        # register, login, logout, me
│       ├── products.py    # product, category and brand reads
│       ├── orders.py      # checkout and order history
│       ├── comments.py    # product comments (public read, login to post)
│       ├── rag.py         # knowledge-base status, search and ask
│       └── admin.py       # hidden admin console API + cloud/AI placeholders
├── data/
│   ├── techworld.db       # created automatically on first start
│   ├── chroma/            # local vector database (created by ingestion)
│   └── knowledge/
│       └── store_faq.md   # store policies indexed by RAG
├── tests/
│   └── test_rag.py        # fast tests with no network calls
├── chatbot.py             # standalone customer chatbot app
├── ingest_rag.py          # CLI: build the RAG knowledge base
├── requirements.txt
└── README.md
```

Every Python file starts with a comment block explaining what it does.

---

## 2. Run the backend

From the `backend/` folder:

```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

uvicorn app.main:app --reload --port 8000
```

> **Python version note:** ChromaDB depends on `onnxruntime`, which may not have
> wheels for the newest Python release yet. If `pip install` fails with
> "No matching distribution found for onnxruntime", create the environment with
> Python 3.14 (or an older supported version):
>
> ```bash
> python3.14 -m venv .venv
> ```

You should see something like:

```text
[startup] SQLite database ready at .../backend/data/techworld.db
INFO:     Uvicorn running on http://127.0.0.1:8000
```

Useful links while the server is running:

| URL | What it is |
| --- | --- |
| <http://127.0.0.1:8000/docs> | Interactive API documentation (try the endpoints here) |
| <http://127.0.0.1:8000/health> | Simple health check |

The database file is created automatically. You do not need to run any
separate database server or migration tool.

For the local admin demonstration, set `ADMIN_USERNAME` and `ADMIN_PASSWORD`
in your shell before starting the server. Do not add real credentials to the
repository. Admin login is disabled if either value is missing. Orders and
sales in this project are demonstration records; no payment is collected.

### Run the frontend at the same time

In a second terminal, from the project root:

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. The frontend talks to
`http://127.0.0.1:8000` by default. To use a different API address, create a
root `.env` file:

```bash
VITE_API_URL=http://127.0.0.1:8000
```

Restart `npm run dev` after changing it.

---

## 3. How the database works

`app/database.py` creates these tables:

| Table | What it stores |
| --- | --- |
| `users` | name, email, password hash, admin flag, banned flag |
| `sessions` | login tokens and their expiry time |
| `admin_sessions` | separate tokens for the admin console |
| `categories` | catalogue category cards |
| `products` | the demo product catalogue, plus an archived flag |
| `orders` | one row per order, shipping details, tracking stage timestamps, and optional demo arrival estimate |
| `order_items` | the products inside each order |
| `comments` | product comments: author, browser session id, body, time |
| `admin_pending_actions` | staged Riko write confirmations bound to an admin session |

Money is stored as **whole paise** in the existing `*_cents` database columns.
That avoids floating-point rounding problems. The API converts paise back to
rupees when it returns JSON. The sample catalogue uses illustrative INR prices,
not current retail offers.

When the database is first created with no orders, the backend seeds a little
demo activity: two demo customers (`demo@techworld.dev` and
`maya@techworld.dev`, password `demo1234`), seven orders over the last ten
days and three comments. That gives the admin charts and reports something to
show. It only runs once.

### Look inside the database

```bash
cd backend
sqlite3 data/techworld.db
```

Useful SQLite commands:

```sql
.tables
SELECT id, name, email, created_at FROM users;
SELECT id, status, total_cents, created_at FROM orders;
SELECT * FROM order_items;
.quit
```

### Reset the database

Stop the backend, delete the file, and start it again:

```bash
rm data/techworld.db
uvicorn app.main:app --reload --port 8000
```

The tables and demo products are recreated automatically.

---

## 4. Login flow in plain English

1. A visitor can browse, search and fill a cart without an account.
2. The header has a **Sign in** button.
3. `POST /api/auth/register` creates an account and returns a token.
4. `POST /api/auth/login` checks the password and returns a token.
5. The frontend saves the token in `localStorage` and sends it as:

   ```http
   Authorization: Bearer <token>
   ```

6. `GET /api/auth/me` returns the current user.
7. The cart's checkout button sends guests to `/login?next=/checkout`.
8. `POST /api/orders` requires a valid token. The backend calculates prices
   from the database — it does **not** trust prices sent by the browser.
9. `POST /api/auth/logout` deletes the session token.

Passwords are hashed with PBKDF2-HMAC-SHA256 and a random salt. Plain-text
passwords are never saved.

---

## 5. API endpoints

### Authentication

| Method | Route | Login needed? | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | no | Create an account |
| `POST` | `/api/auth/login` | no | Sign in and receive a token |
| `POST` | `/api/auth/logout` | yes | Delete the current session |
| `GET` | `/api/auth/me` | yes | Return the current profile |

### Catalogue (read-only)

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/products` | List/search products |
| `GET` | `/api/products/{slug}` | One product |
| `GET` | `/api/categories` | Category cards |
| `GET` | `/api/brands` | Brand names |

Query examples for `/api/products`:

```text
?q=oled
?category=laptops&sort=price-asc
?featured=true&limit=8
```

### Orders (login required)

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/orders` | Place an order |
| `GET` | `/api/orders` | List my orders |
| `GET` | `/api/orders/{id}` | One of my orders |

### Comments

| Method | Route | Login needed? | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/products/{slug}/comments` | no | Read a product's comments |
| `POST` | `/api/products/{slug}/comments` | yes | Post a comment (sends `session_id`) |
| `DELETE` | `/api/comments/{id}` | yes | Delete your own comment |

### Admin console (separate admin login)

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/admin/login` | Sign in; returns an `adm-…` token + session id |
| `GET` | `/api/admin/me` | Current admin profile |
| `POST` | `/api/admin/logout` | End the admin session |
| `GET` | `/api/admin/overview` | Dashboard stats, 7-day sales, top products |
| `GET` | `/api/admin/products` | All products, including archived |
| `POST` | `/api/admin/products` | Add a product |
| `PATCH` | `/api/admin/products/{id}` | Change price, stock, quantity, featured or archived |
| `DELETE` | `/api/admin/products/{id}` | Archive a product (keeps order history) |
| `GET` | `/api/admin/users` | Customers with order counts and spend |
| `POST` | `/api/admin/users/{id}/ban` | Ban a customer (blocks sign-in) |
| `POST` | `/api/admin/users/{id}/unban` | Unban a customer |
| `DELETE` | `/api/admin/users/{id}` | Delete a customer and their data |
| `GET` | `/api/admin/orders` | Every order with tracking timeline |
| `PATCH` | `/api/admin/orders/{id}` | Update order stage (`accepted`, `shipped`, `out-for-delivery`, `delivered`) and demo arrival estimate |
| `GET` | `/api/admin/comments` | Every comment with browser session id |
| `DELETE` | `/api/admin/comments/{id}` | Delete any comment |
| `GET` | `/api/admin/suggestions` | Store-rule low-stock and order insights |
| `POST` | `/api/admin/assistant` | Ask Riko (admin-only assistant) a question or stage a validated change |
| `POST` | `/api/admin/assistant/stream` | Stream Riko replies incrementally via Server-Sent Events (`text/event-stream`) |
| `POST` | `/api/admin/assistant/confirm` | Confirm or cancel a staged Riko product/order/goal change |
| `POST` | `/api/admin/upload-image` | Convert an admin-uploaded image locally into `public/products/*.jpg` |
| `POST` | `/api/admin/transcribe-audio` | Optional voice transcription fallback (`gemini-3.5-transcribe`) when browser SpeechRecognition is unavailable |

The admin API is protected by its own `admin_sessions` table and the
`get_current_admin` dependency; a customer login never grants admin access.

#### Cloud API and AI placeholders

The admin console is designed to be cloud-driven, but everything runs locally
for now. The three places to replace are marked in `app/routers/admin.py`:

- `_check_admin_credentials()` — currently compares `ADMIN_USERNAME` /
  `ADMIN_PASSWORD` from the server environment. Swap for your cloud identity
  provider.
- `_build_suggestions()` — SQL heuristics for low stock and activity. Call your
  cloud AI here to generate richer suggestions.
- `_assistant_reply()` — answers from local sales data. Call your cloud AI here
  for a real assistant.

Set the credentials with environment variables before starting the server:

```bash
export ADMIN_USERNAME=your-admin-username
export ADMIN_PASSWORD='your-private-admin-password'
```

On the frontend, point the console at a remote API with `VITE_ADMIN_API_URL`.

## 6. Try it with curl

Register and copy the token from the response:

```bash
curl -X POST http://127.0.0.1:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Avery Johnson","email":"avery@example.com","password":"password123"}'
```

Use the token to place an order:

```bash
curl -X POST http://127.0.0.1:8000/api/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer PASTE_TOKEN_HERE" \
  -d '{
    "items": [{"product_id": "p01", "quantity": 1}],
    "customer_name": "Avery Johnson",
    "email": "avery@example.com",
    "phone": "555-0100",
    "address": "12 Market Street",
    "city": "Portland",
    "postal_code": "97201",
    "country": "United States"
  }'
```

The `/docs` page is the easiest way to explore all of this: expand a route,
click **Try it out**, and fill in the JSON.

---

## 7. The two chatbots (Customer Advisor & Admin Riko)

Both chatbots run inside the main FastAPI server on port `8000` (`app/routers/customer_chat.py` and `app/routers/admin.py`) and remain strictly separated by authentication, routes, data queries, and UI:

- **Storefront customer advisor (Rioto)** (`GET /api/user/chat/context`, `POST /api/user/chat`, `POST /api/user/chat/order-confirm`): uses hybrid SQLite queries plus the Chroma/Gemini embedding RAG index (`backend/app/services/rag/`, active collection via `gemini-embedding-2` / `gemini-embedding-001`), clarifies preferences first for broad category asks while showing specific models immediately, keeps public comments distinct from verified specs, reads personal orders strictly via `WHERE user_id = ?`, and enforces a backend two-step double confirmation (`review` -> `final_confirm` -> `executed`) in `customer_pending_orders` before creating an order. Never exposes admin capabilities.
- **Riko (admin-only assistant)** (`POST /api/admin/assistant`, `POST /api/admin/assistant/confirm`): protected by `get_current_admin` (`admin_sessions`), uses targeted admin queries for catalogue/stock quantities, daily sales reports, financial goal math, orders, and customer feedback, and requires explicit confirmation before applying product/order/goal writes.

Set `GEMINI_API_KEY` in the backend environment to enable Gemini responses:

- `GEMINI_ROUTINE_MODELS` (default `gemini-3.5-flash-lite,gemini-3.1-flash-lite`) serves routine storefront/admin queries and tool calls.
- `GEMINI_COMPLEX_MODELS` (default `gemini-3.6-flash,gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`) serves detailed specification synthesis and source-page analysis.
- `GEMINI_TRANSCRIBE_MODEL` (default `gemini-3.5-transcribe`) backs `POST /api/admin/transcribe-audio` conservatively (3 RPM / 10K TPM / 25 RPD local estimate).

When `GEMINI_API_KEY` is omitted or temporarily exhausted/unavailable, both assistants fail over once per approved candidate model and then fall back gracefully to local SQLite-grounded Python handlers without failing or leaking credentials. `backend/chatbot.py` remains available as an optional standalone launcher for the customer endpoint on port `8002`.

---

## 8. RAG knowledge base

RAG (**retrieval-augmented generation**) means: before the AI answers, we
search our own documents for the most relevant passages and give those
passages to the model as context. The model does not need to memorise the
catalogue; it reads the retrieved text.

### How the pipeline works

```text
catalogue JSON ─┐
reviews (SQLite)├─> loaders.py ─> chunker.py ─> embedder.py ─> ChromaDB
project docs ───┤                (~900 chars)   (Gemini)       (data/chroma)
store FAQ ──────┘

user question ──> embedder.py ──> ChromaDB search ──> top chunks ──> Gemini answer
```

The code lives in `app/services/rag/`. Each file does one job:

| File | Job |
| --- | --- |
| `config.py` | Read every RAG setting from environment variables |
| `types.py` | The `Document`, `Chunk` and `RetrievedChunk` data classes |
| `chunker.py` | Split long text into searchable pieces with title + overlap |
| `loaders.py` | Read products, reviews, project docs and the store FAQ |
| `embedder.py` | Call `gemini-embedding-2` / `gemini-embedding-001` |
| `store.py` | Save vectors in Chroma and search them again |
| `ingest.py` | The load → chunk → embed → store flow |
| `retriever.py` | Embed a query and return matching chunks |
| `answer.py` | Ask Gemini to answer using only the retrieved context |

Two rules keep search quality high:

1. **Documents use `RETRIEVAL_DOCUMENT`, queries use `RETRIEVAL_QUERY`.**
   Gemini expects this difference.
2. **One collection contains vectors from one model only.** Different models
   produce different vector spaces even at the same dimension. The chosen model
   is saved in `data/chroma/active_index.json`, and queries reuse it.

### Build the index

Ingestion is a separate command because embedding hundreds of chunks uses API
quota. Run it from `backend/` whenever the source files change:

```bash
cd backend
python ingest_rag.py --rebuild
```

Useful options:

```bash
python ingest_rag.py --dry-run          # chunk only, no API calls
python ingest_rag.py --only products    # one source (repeatable)
python ingest_rag.py --rebuild          # delete the old index first
```

A full run indexes roughly **150 documents into ~450 chunks**. The free tier
allows about **30,000 embedding tokens per minute**, so the embedder pauses
between batches and a full build takes a few minutes. That is expected.

### Settings

All settings are optional; the defaults work for the demo.

| Variable | Default | Meaning |
| --- | --- | --- |
| `RAG_EMBEDDING_MODELS` | `gemini-embedding-2,gemini-embedding-001` | Priority list; the first working model is used |
| `RAG_EMBEDDING_DIM` | `768` | Vector size (must be the same for documents and queries) |
| `RAG_CHROMA_DIR` | `backend/data/chroma` | Folder for the local vector database |
| `RAG_COLLECTION_PREFIX` | `techworld_knowledge` | Collection name prefix |
| `RAG_CHUNK_SIZE` | `900` | Target chunk size in characters |
| `RAG_CHUNK_OVERLAP` | `150` | Characters repeated between chunks |
| `RAG_EMBED_BATCH` | `32` | Texts per embedding request (maximum 100) |
| `RAG_TPM_LIMIT` | `24000` | Conservative tokens-per-minute budget for pacing (`0` disables it) |
| `RAG_TOP_K` | `6` | Default number of chunks returned |
| `RAG_MIN_SCORE` | `0.35` | Minimum cosine similarity to keep a result |

### Query it

Start the backend (`uvicorn app.main:app --reload --port 8000`) and try:

```bash
# What is in the index?
curl -s http://127.0.0.1:8000/api/rag/status | python3 -m json.tool

# Raw similarity search
curl -s -X POST http://127.0.0.1:8000/api/rag/search \
  -H "Content-Type: application/json" \
  -d '{"query":"gaming laptop under 80000","top_k":4}' | python3 -m json.tool

# Grounded answer with citations
curl -s -X POST http://127.0.0.1:8000/api/rag/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"What is the return window?"}' | python3 -m json.tool
```

`/api/rag/search` returns the chunks themselves. `/api/rag/ask` sends those
chunks to Gemini with a strict instruction: answer only from the context, cite
`[1]`, `[2]`, and say "I don't have that information..." when the answer is
missing. If Gemini is unavailable, the endpoint still returns the best raw
passages.

### Troubleshooting

- **`429 RESOURCE_EXHAUSTED` while ingesting** — the free tier counts tokens
  per minute. Keep `RAG_TPM_LIMIT` at a safe value (24000 by default), or wait a
  minute and rerun. The embedder retries and honours Gemini's suggested delay.
- **`No RAG index has been built yet`** — run `python ingest_rag.py --rebuild`.
- **Model/dimension mismatch** — changing `RAG_EMBEDDING_MODELS` or
  `RAG_EMBEDDING_DIM` starts a different collection. Run `--rebuild`; do not
  mix two models in one index.
- **No search results** — lower `RAG_MIN_SCORE` a little, or check that the
  source actually appears in the ingest summary.
- **`pip install` fails on `onnxruntime`** — Chroma depends on onnxruntime,
  which may not have wheels for the newest Python. Create the virtual
  environment with Python 3.14 (or an older supported version) and reinstall
  `requirements.txt`.

### Run the RAG tests

The tests use a fake 3-dimension vector and a temporary Chroma folder, so they
need no API key and no network:

```bash
cd backend
python -m pytest tests -q
```

---

## 9. Notes before public deployment

This is a learning/demo backend. Before a real shop:

- serve the API over HTTPS;
- use httpOnly cookies instead of `localStorage` for session tokens if this grows beyond a class demo;
- add rate limiting on login and registration;
- replace demo admin credential checks with the selected cloud identity provider;
- replace the local assistant heuristics with the configured cloud AI API if needed;
- keep database backups;
- use a production database and HTTPS deployment rather than the local SQLite file.

For learning FastAPI and SQLite, the current structure is intentionally
small and readable. Change one file at a time and use `/docs` to test it.
