# TechWorld app workflow and API guide

This guide explains how the storefront, customer account, admin console, and chatbot work together, and lists the backend API routes with their purpose.

## 1. The parts of the app

- **Frontend:** React/Vite website. `VITE_API_URL` selects the main backend. `VITE_ADMIN_API_URL` can point the admin console at a different backend. `VITE_CHAT_API_URL` can point the customer chatbot at a separate backend; by default it uses the main API.
- **Main backend:** FastAPI app in `backend/app/main.py`. It connects the auth, product, comments, orders, customer-chat, and admin routers.
- **Database:** SQLite. It stores customer and admin sessions, users, product catalog, comments, orders, and order lines.
- **Optional chatbot launcher:** `backend/chatbot.py` runs the same customer-chat router as a separate service, such as on port 8002. The main API already includes that router.

For local development, the usual main API is `http://127.0.0.1:8000`; the frontend development server is commonly `http://127.0.0.1:5173` or `:5174`. Ports can be changed using the environment settings and Uvicorn/Vite launch arguments.

## 2. How frontend API requests work

Frontend API calls use `apiRequest()` in `src/lib/api.ts`. It:

1. Joins the configured API host with the route path.
2. Sends JSON when a request has a body.
3. Adds `Authorization: Bearer <token>` when the caller supplies a session token.
4. Turns non-success responses into readable JavaScript errors.

Admin calls use `adminRequest()` in `src/lib/adminApi.ts`, which uses `VITE_ADMIN_API_URL` and adds the admin token. Customer and admin tokens are separate and stored under different browser storage keys.

## 3. Customer workflows

### Browse products

The storefront currently uses its frontend catalog for the main browsing experience. The backend also exposes catalog endpoints for integrations and server-driven browsing:

| Method and path | Login? | Why it exists |
| --- | --- | --- |
| `GET /api/products` | No | List active products. Optional query parameters: `q`, `category`, `brand`, `featured`, `sort`, `limit`, `offset`. |
| `GET /api/products/{slug}` | No | Fetch one active product by its URL slug. |
| `GET /api/categories` | No | Return category cards and descriptions. |
| `GET /api/brands` | No | Return distinct active catalog brands. |

### Register, sign in, and sign out

Registering or signing in returns a session token. The frontend stores it and uses it for account-only actions. On reload, the app checks whether the saved token still identifies a valid user.

| Method and path | Login? | Why it exists |
| --- | --- | --- |
| `POST /api/auth/register` | No | Create a customer account and sign it in immediately. Body: name, email, password. |
| `POST /api/auth/login` | No | Verify email/password and create a customer session. |
| `GET /api/auth/me` | Customer token | Restore the signed-in customer profile after reload. |
| `POST /api/auth/logout` | Customer token | Revoke the current customer session. |

### Product comments

Anyone can view comments. Only a signed-in customer can post or delete their own comment. The browser session ID is included when posting so the admin view can distinguish browsing sessions.

| Method and path | Login? | Why it exists |
| --- | --- | --- |
| `GET /api/products/{slug}/comments` | No | Load comments for a product. |
| `POST /api/products/{slug}/comments` | Customer token | Add a comment. Body includes `body` and `session_id`. |
| `DELETE /api/comments/{comment_id}` | Customer token | Delete the signed-in customer’s own comment. |

### Checkout and order history

The browser sends product IDs and quantities; the backend looks up prices and stock itself, calculates the totals, creates the order, and updates inventory in one database transaction. This is a demo order flow; no payment provider is connected.

| Method and path | Login? | Why it exists |
| --- | --- | --- |
| `POST /api/orders` | Customer token | Create an order from cart product IDs/quantities and shipping/contact details. The backend validates current stock and calculates the INR total. |
| `GET /api/orders` | Customer token | List only the signed-in customer’s orders. |
| `GET /api/orders/{order_id}` | Customer token | Fetch one order only if it belongs to the signed-in customer. |

### Customer chatbot

The customer assistant is independent of the admin assistant. The frontend sends the browser session, recent conversation history, current page/product context, cart lines, and the optional customer token. Signed-in users can ask about their own orders; the assistant does not receive other users’ data.

| Method and path | Login? | Why it exists |
| --- | --- | --- |
| `GET /api/user/chat/context?path=...&product_slug=...` | No | Identify the page and provide a grounded product introduction or suggestions. |
| `POST /api/user/chat` | Optional customer token | Send a customer message and receive a reply plus recommended products. Body can include `message`, `session_id`, `history`, and `context` (page path/product and cart lines). |
| `GET /health` on the standalone chatbot app | No | Check that the optional separate chatbot service is responding. |

If `VITE_CHAT_API_URL` is unset, the customer chat uses the main API host. If set, only customer chat uses that separate host. The main backend can use local catalog logic and optionally Gemini when configured server-side.

## 4. Admin workflow

The admin area has its own login and session token. Customer login never grants admin access. Admin routes require `Authorization: Bearer <admin-token>` except for login. The server must have `ADMIN_USERNAME` and `ADMIN_PASSWORD` configured; without them admin login returns a configuration error.

| Method and path | Why it exists |
| --- | --- |
| `POST /api/admin/login` | Check configured admin credentials and create a separate admin session. |
| `GET /api/admin/me` | Validate the saved admin token and restore the admin profile/session after reload. |
| `POST /api/admin/logout` | Revoke the current admin session. |
| `GET /api/admin/overview` | Load dashboard totals, 7-day sales data, top products, low-stock count, and recent orders. |
| `GET /api/admin/products` | List all products, including archived ones. |
| `POST /api/admin/products` | Add a catalog product. Body includes name, brand, category, price, stock, summary, description, image URL, and featured status. |
| `POST /api/admin/upload-image` | Upload an image as base64; returns a local product image URL. |
| `PATCH /api/admin/products/{product_id}` | Update product details, price, stock, featured state, or archive state. |
| `DELETE /api/admin/products/{product_id}` | Archive a product. The row stays in the database so existing orders retain their product reference. |
| `GET /api/admin/users` | List customers with account state, order count, and total spend. |
| `POST /api/admin/users/{user_id}/ban` | Ban a customer and revoke their active customer sessions. |
| `POST /api/admin/users/{user_id}/unban` | Restore a banned customer’s ability to sign in. |
| `DELETE /api/admin/users/{user_id}` | Permanently delete a customer and their orders, order items, comments, and sessions. |
| `GET /api/admin/orders` | List all orders newest first. |
| `PATCH /api/admin/orders/{order_id}` | Update order status and/or the demo estimated arrival date. |
| `GET /api/admin/comments?limit=250` | List recent comments with customer, product, and browser-session details. `limit` is capped by the backend. |
| `DELETE /api/admin/comments/{comment_id}` | Remove a comment from the storefront. |
| `GET /api/admin/suggestions` | Load stock/activity suggestions. Current response explicitly identifies itself as placeholder data, not live AI analysis. |
| `POST /api/admin/assistant` | Send a message and conversation history to the admin assistant. It may return a staged action requiring confirmation. |
| `POST /api/admin/assistant/confirm` | Confirm or cancel a staged assistant action using `action_id` and `decision`. |

## 5. Typical end-to-end sequences

### Customer places a demo order

```mermaid
sequenceDiagram
    participant C as Customer
    participant UI as Storefront
    participant API as FastAPI
    participant DB as SQLite
    C->>UI: Sign in
    UI->>API: POST /api/auth/login
    API->>DB: Verify password and create session
    API-->>UI: Customer token and profile
    C->>UI: Submit checkout
    UI->>API: POST /api/orders with product IDs and quantities
    API->>DB: Recheck prices/stock, save order, update stock
    API-->>UI: Order details and demo tracking status
```

### Admin manages the store

```mermaid
sequenceDiagram
    participant A as Admin
    participant UI as Admin console
    participant API as FastAPI
    participant DB as SQLite
    A->>UI: Sign in
    UI->>API: POST /api/admin/login
    API->>DB: Verify configured credentials and create admin session
    API-->>UI: Admin token and session ID
    UI->>API: GET /api/admin/overview with Bearer token
    API->>DB: Read sales, products, orders, customers
    API-->>UI: Dashboard data
    A->>UI: Update a product
    UI->>API: PATCH /api/admin/products/{product_id}
    API->>DB: Validate and save product update
    API-->>UI: Updated product
```

## 6. Health checks and common errors

| Method and path | Meaning |
| --- | --- |
| `GET /` | Main API name/status and links to docs/health. |
| `GET /health` | Main backend readiness check; returns `{"status":"ok"}` when available. |
| `GET /docs` | FastAPI interactive API reference. |

Common status codes: `400` invalid operation or unavailable stock; `401` missing/invalid login; `403` banned account or forbidden action; `404` record not found or not owned by the caller; `409` duplicate email; `422` invalid request fields; `503` service/configuration/database temporarily unavailable.

## 7. Where to look in the code

- `src/lib/api.ts` — shared frontend HTTP helper and main API host.
- `src/lib/adminApi.ts` — admin and comment API wrappers.
- `src/store/AuthProvider.tsx` — customer session lifecycle.
- `src/store/AdminAuthProvider.tsx` — separate admin session lifecycle.
- `backend/app/main.py` — router registration, CORS, startup, health routes.
- `backend/app/routers/` — endpoint implementations.
- `backend/app/schemas.py` — request/response validation shapes.
- `backend/app/database.py` — SQLite tables and database helpers.
- `backend/app/services/customer_chat.py` — grounded customer assistant workflow.

The API documentation at `/docs` is the most direct way to inspect current request fields and response shapes while the backend is running.
