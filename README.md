# PixelMart Server

REST API for PixelMart, a multi-vendor digital product marketplace.

## Purpose

PixelMart Server is an Express + MongoDB API that powers PixelMart. It handles Better Auth JWT verification, role based access for buyers, sellers and admins, product and category management, orders, Stripe payments, private file downloads, reviews and dashboard analytics.

## Live URLs

- Server API: [SERVER_LIVE_URL]
- Client: [CLIENT_LIVE_URL]

## Key Features

- Better Auth JWT verification through the client JWKS endpoint. Role and account status are loaded from MongoDB on every request, so blocked accounts always receive `403`.
- Role based middleware for admin, seller and buyer access (`verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer`).
- Seller application flow: buyers apply, admins review and approve or reject.
- Category management and product CRUD with admin moderation (approve, reject, archive, delete).
- Public product search, filters (category, seller, price range, rating, file type), sorting and pagination.
- Stripe Checkout with server side price calculation. The platform keeps a 10 percent commission and the seller earns 90 percent.
- Payment verification endpoint (`POST /orders/verify`) and a signature verified Stripe webhook.
- Private product files stored in Supabase Storage and delivered through short lived signed download URLs (300 seconds) only to buyers with a paid order.
- Reviews limited to verified purchases, with one review per buyer per product.
- MongoDB aggregation pipelines for buyer, seller and admin dashboard analytics.
- Indexes are created lazily on first use by the models that need them.
- Centralized error handling and a JSON 404 handler.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime and framework | Node.js, Express |
| Database | MongoDB native driver |
| Payments | Stripe (Checkout, webhooks) |
| File storage | Supabase Storage |
| Token verification | `jose` (remote JWKS verification in `verifyToken`) |

## NPM Packages

### dependencies

| Package | Purpose |
| --- | --- |
| `@stripe/stripe-js` | Stripe.js browser SDK loader |
| `@supabase/supabase-js` | Supabase client for Storage |
| `cors` | Express CORS origin control |
| `dotenv` | Loads environment variables from file |
| `express` | Web framework for REST API |
| `jose` | JWT and remote JWKS verification |
| `mongodb` | Official MongoDB Node.js driver |
| `next` | Next.js framework package (not imported in `src`) |
| `stripe` | Stripe server-side Node.js SDK |

### devDependencies

| Package | Purpose |
| --- | --- |
| `@eslint/js` | ESLint recommended JavaScript configs |
| `eslint` | JavaScript linter |
| `eslint-plugin-import` | ESLint import rules plugin |
| `globals` | Global variable definitions for ESLint |

## Folder Structure

```
src/
  app.js            Express app, CORS, middleware mounts and route registration
  config/           MongoDB, Stripe and Supabase Storage clients
  middleware/       verifyToken, role guards, database middleware and error handlers
  module/
    cart/           Buyer cart and cart checkout
    category/       Public categories and admin category CRUD
    dashboard/      Buyer, seller and admin dashboard analytics
    download/       Paid order download listing and signed URL generation
    homepage/       Public homepage content (featured, trending, creators, reviews)
    order/          Orders, pricing, checkout and admin order/payment views
    payment/        Stripe webhook and checkout verification
    product/        Public product search and seller/admin product management
    review/         Product reviews and admin review moderation
    seller/         Seller applications, public profiles, sales, earnings and reviews
    user/           Current user profile and admin user management
  utils/            ObjectId, pagination, text and id filter helpers
server.js           Local server entry point, exports the app for serverless
```

## API Overview

Access values: `public` (no token), `logged in` (any valid token), `buyer`, `seller`, `admin`. Role guards also require a valid token.

### Public

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/` | public | Health check message |
| GET | `/products` | public | Search, filter, sort and paginate approved products |
| GET | `/products/:idOrSlug` | public | Product detail by id or slug |
| GET | `/products/:productId/reviews` | public | List verified purchase reviews for a product |
| GET | `/homepage/featured-products` | public | Featured products |
| GET | `/homepage/trending-products` | public | Trending products |
| GET | `/homepage/featured-creators` | public | Featured sellers |
| GET | `/homepage/customer-reviews` | public | Recent customer reviews |
| GET | `/categories` | public | List active categories |
| GET | `/sellers/:id` | public | Public seller profile |

### Logged In

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/users/me` | logged in | Current user profile |
| PATCH | `/users/me` | logged in | Update current user profile |
| GET | `/seller-applications/me` | logged in | View own seller application |

### Buyer

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/seller-applications` | buyer | Submit seller application |
| POST | `/products/:productId/reviews` | buyer | Create review for a purchased product |
| PATCH | `/products/:productId/reviews/:reviewId` | buyer | Update own review |
| DELETE | `/products/:productId/reviews/:reviewId` | buyer | Delete own review |
| GET | `/cart` | buyer | Get cart |
| POST | `/cart` | buyer | Add product to cart |
| DELETE | `/cart/:productId` | buyer | Remove product from cart |
| POST | `/cart/checkout` | buyer | Create Stripe Checkout session for cart |
| POST | `/orders/preview` | buyer | Price an order without saving it |
| POST | `/orders/checkout` | buyer | Create order and Stripe Checkout session |
| POST | `/orders/verify` | buyer | Verify a Stripe Checkout session for an order |
| GET | `/orders/my` | buyer | List own orders |
| GET | `/orders/:id` | buyer | Get own order detail |
| POST | `/orders/:id/cancel` | buyer | Cancel a pending order |
| GET | `/downloads` | buyer | List purchased products available to download |
| POST | `/downloads/:productId` | buyer | Get short lived signed download URL |
| GET | `/dashboard/buyer` | buyer | Buyer dashboard analytics |

### Seller

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/seller/products/upload-url` | seller | Create signed Supabase upload URL |
| POST | `/seller/products` | seller | Create product |
| GET | `/seller/products` | seller | List own products |
| GET | `/seller/products/:id` | seller | Get own product |
| PATCH | `/seller/products/:id` | seller | Update own product |
| DELETE | `/seller/products/:id` | seller | Delete own product |
| GET | `/seller/sales` | seller | List sales |
| GET | `/seller/earnings` | seller | Earnings summary |
| GET | `/seller/reviews` | seller | Reviews for seller products |
| GET | `/dashboard/seller` | seller | Seller dashboard analytics |

### Admin

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/users` | admin | List users |
| GET | `/admin/users/:id` | admin | Get user detail |
| PATCH | `/admin/users/:id/role` | admin | Change user role |
| PATCH | `/admin/users/:id/block` | admin | Block user |
| PATCH | `/admin/users/:id/unblock` | admin | Unblock user |
| GET | `/admin/seller-applications` | admin | List seller applications |
| GET | `/admin/seller-applications/:userId` | admin | Get seller application |
| PATCH | `/admin/seller-applications/:userId/approve` | admin | Approve seller application |
| PATCH | `/admin/seller-applications/:userId/reject` | admin | Reject seller application |
| GET | `/admin/categories` | admin | List all categories |
| POST | `/admin/categories` | admin | Create category |
| PATCH | `/admin/categories/:id` | admin | Update category |
| DELETE | `/admin/categories/:id` | admin | Delete category |
| GET | `/admin/products` | admin | List all products |
| GET | `/admin/products/:id` | admin | Get product detail |
| PATCH | `/admin/products/:id/approve` | admin | Approve product |
| PATCH | `/admin/products/:id/reject` | admin | Reject product |
| PATCH | `/admin/products/:id/archive` | admin | Archive product |
| DELETE | `/admin/products/:id` | admin | Delete product |
| GET | `/admin/reviews` | admin | List reviews |
| DELETE | `/admin/reviews/:id` | admin | Delete review |
| GET | `/admin/orders` | admin | List orders |
| GET | `/admin/orders/:id` | admin | Get order detail |
| GET | `/admin/payments` | admin | List payments |
| GET | `/admin/payments/:id` | admin | Get payment detail |
| GET | `/dashboard/admin` | admin | Admin dashboard analytics |

### Payments and Webhooks

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/webhooks/stripe` | public (Stripe signature) | Fulfill paid orders and cancel expired sessions |
| POST | `/orders/checkout` | buyer | Start Stripe Checkout |
| POST | `/orders/verify` | buyer | Confirm payment status with Stripe |
| POST | `/cart/checkout` | buyer | Checkout the buyer cart |

## Environment Variables

Create `.env` from `.env.example` and fill in your own values. Never commit `.env`.

| Variable | Purpose | Example |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | `mongodb+srv://user:pass@cluster.mongodb.net/pixelmart` |
| `CLIENT_URL` | Client base URL, used for CORS, JWKS (`/api/auth/jwks`) and Stripe redirects | `https://your-client-url.vercel.app` |
| `JWT_ISSUER` | Optional expected JWT issuer | `https://your-client-url.vercel.app` |
| `PORT` | Local HTTP port (default `8000`) | `8000` |
| `NODE_ENV` | Set to `production` to skip `app.listen` on serverless | `development` |
| `STRIPE_SECRET_KEY` | Stripe secret API key | `sk_test_your_value_here` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | `whsec_your_value_here` |
| `SUPABASE_URL` | Supabase project URL | `https://your-project.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key, server only | `your_value_here` |
| `SUPABASE_BUCKET` | Storage bucket for product files (default `product-files`) | `product-files` |

## Getting Started

```bash
git clone <repo-url>
cd server-pixel-mart
npm install
cp .env.example .env
```

Fill in the `.env` values listed above. Then start the development server:

```bash
npm run dev
```

`npm run dev` runs `nodemon server.js` on `PORT` (default `8000`). The production start script is `npm start` (`node server.js`).

### Testing Stripe Locally

Run the Stripe CLI listener in a second terminal:

```bash
stripe listen --forward-to localhost:8000/webhooks/stripe
```

If you use another `PORT`, replace `8000` with that port. Copy the webhook signing secret printed by the CLI into `STRIPE_WEBHOOK_SECRET`.

## Deployment Notes

- Deployed on Vercel. `server.js` only calls `app.listen` when `NODE_ENV` is not `production`; on Vercel the exported Express app is used instead.
- The Stripe webhook route needs the raw request body and is registered before `express.json()`.
- CORS only allows the configured `CLIENT_URL` (plus `http://localhost:3000` for local development).

## Security

- Secrets are stored only in environment variables; `.env` is ignored by git.
- The Supabase service role key is only used on the server and is never sent to the client.
- Prices and totals are always calculated on the server from database products; the client only sends product ids.
- Stripe webhook events are signature verified, and payments are also verified directly with Stripe.
