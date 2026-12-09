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
│   └── routers/
│       ├── auth.py        # register, login, logout, me
│       ├── products.py    # product, category and brand reads
│       ├── orders.py      # checkout and order history
│       ├── comments.py    # product comments (public read, login to post)
│       └── admin.py       # hidden admin console API + cloud/AI placeholders
├── data/
│   └── techworld.db       # created automatically on first start
├── chatbot.py             # standalone customer chatbot app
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
| `GET` | `/api/admin/suggestions` | Dummy placeholder stock/activity recommendations |
| `POST` | `/api/admin/assistant` | Ask Riko (admin-only assistant) a question or stage an action |
| `POST` | `/api/admin/assistant/confirm` | Confirm or cancel a staged Riko product/order/goal change |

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

- **Storefront customer advisor** (`GET /api/user/chat/context`, `POST /api/user/chat`): uses public non-archived catalogue data, public comments (distinguished from verified specs), validated cart IDs, and—only when a valid customer Bearer token is present—that signed-in customer's own orders (`WHERE user_id = ?`). Never exposes admin capabilities.
- **Riko (admin-only assistant)** (`POST /api/admin/assistant`, `POST /api/admin/assistant/confirm`): protected by `get_current_admin` (`admin_sessions`), uses targeted admin queries for catalogue/stock quantities, daily sales reports, financial goal math, orders, and customer feedback, and requires explicit confirmation before applying product/order/goal writes.

Set `GEMINI_API_KEY` in the backend environment to enable Gemini responses (optional `GEMINI_MODEL`, default `gemini-2.5-flash`). When `GEMINI_API_KEY` is omitted or unreachable, both assistants fall back gracefully to local SQLite-grounded Python handlers without failing or leaking credentials. `backend/chatbot.py` remains available as an optional standalone launcher for the customer endpoint on port `8002`.

---

## 8. Notes before public deployment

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
