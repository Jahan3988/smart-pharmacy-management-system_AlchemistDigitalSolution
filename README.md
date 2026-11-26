# Smart Pharmacy Management System

The application includes a responsive Next.js dashboard, Supabase Auth/RBAC, and pending Supabase database migrations. Dashboard, category, inventory, and POS data are queried from Supabase; the UI does not substitute sample records. The Supabase project has not yet been configured or verified in this environment, so this repository is not production-ready.

- [Environment variables and provider setup](docs/environment.md)
- [Database migration and first-tenant setup](supabase/README.md)
- GitHub Actions runs lint, typecheck, authorization tests, and a production build on pushes and pull requests.
- `vercel.json` configures the Next.js build; Vercel does not apply database migrations.

## Local development

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
# Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local
npm run dev
```

Open `http://localhost:3000`. Admin invitations additionally require `SUPABASE_SERVICE_ROLE_KEY`, which is used only by server-side code. Never expose or commit that key.

## Authentication and authorization

- Password sign-in, sign-out, and session refresh use Supabase Auth.
- Password recovery uses Supabase Auth PKCE callbacks. Team registration is invitation-based so every account receives an assigned pharmacy role; unrestricted public sign-up is not enabled.
- Protected pages resolve the authenticated profile, active pharmacy membership, and role on the server. Cashier access is restricted to dashboard, medicine/stock lookup, POS sales, receipts, and customer returns; Admin-only modules are guarded on the server and in the database.
- Sidebar visibility is only a UI convenience. Server page/action guards and database RLS enforce access independently.
- Admins can invite users and manage pharmacy memberships from `/user-management`. Supabase Auth invitations require the server-side service-role key and configured Supabase email delivery.
- Users with multiple pharmacy memberships can switch the active pharmacy; the selected pharmacy is checked against their active server-fetched memberships.
- Authentication cannot fully work until the Supabase URL and publishable key are configured and the pending database migrations are reviewed and applied to the intended project. Connectivity has not yet been verified.
- Add your local and deployed `/auth/callback` URLs to the Supabase Auth redirect allow list. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the legacy anon-key environment name remains supported temporarily.

Run the local authorization matrix tests with `npm run test:authz`.

## Database architecture

The Supabase migrations in `supabase/migrations` define pharmacy tenants, locations, memberships, the requested pharmacy domain tables, indexes, constraints, audit triggers, Row Level Security, and transactional RPC functions. Follow-on migrations add dashboard aggregates, default categories, medicine units/minimum stock, and safe/Admin-only inventory views. Admin and Cashier memberships are scoped to a pharmacy; both roles can work across its active locations. Cashiers cannot read procurement records or batch purchase costs, and dashboard financial summaries are Admin-only.

Stock is changed through database functions, not client-side arithmetic:

- `receive_purchase_order` records an idempotent receipt, adds batch stock, updates received quantities, and records inventory movements in one transaction.
- `post_sale` locks eligible, unexpired batches, deducts stock using FEFO, derives batch prices and tax in PostgreSQL, applies a percentage discount, generates a unique invoice number, and writes the sale and movement records atomically. Insufficient eligible stock rolls back the entire sale.
- `process_customer_return` validates unreturned quantities under a sale-row lock, refunds the original batch's discounted price and tax, and restocks only unexpired items into their original batches. `process_supplier_return` locks batches, validates the selected expiry/damage reason and available stock, and records the purchase-cost debit. Both update totals and inventory atomically and generate unique credit/debit document numbers.
- `add_stock` is an Admin-only, reason-required manual stock entry. A trigger records every batch quantity change in `inventory_movements`.
- Cashier stock lookup uses `medicine_batch_inventory`; only Admins can read the purchase-cost view `medicine_batch_costs` or procurement records.
- The POS searches active medicines by name, generic formula, brand, or barcode; filters by category; and supports quantity changes, item removal, payment selection, and A4/thermal printing. Receipts include invoice, cashier, location, batch, discount, tax, and total details.
- Customer returns search completed invoice numbers, display remaining returnable quantities, and issue printable credit receipts. Supplier returns are Admin-only; near-expiry means expiring within 30 days, matching the inventory screen, and confirmed returns issue printable debit notes.
- `get_pharmacy_dashboard_summary` aggregates daily/monthly sales, gross profit, unexpired-stock valuation, procurement counts, and inventory alerts using the pharmacy time zone. The dashboard shows recent sales permitted by RLS and Admin-only recent purchase orders.
- The Admin-only `/alerts` workspace resolves global and per-medicine expiry/low-stock thresholds, groups expired, expiring-soon, and low-stock batches, and can prefill a new purchase order with the selected medicine.
- The Admin-only `/reports` workspace uses transaction and batch-cost records for daily/monthly sales, refunds, gross profit, stock valuation, expiry, purchases, supplier/customer returns, and cashier performance. Refunds reduce revenue and tax; COGS is reversed only for restocked customer returns. Operating expenses are not tracked, so net operating profit is not reported.
- Gross profit is sales margin after returns and cost of goods, before operating expenses; the current schema does not record operating expenses.
- Low-stock counts use the most-specific enabled alert threshold (medicine/location, medicine, category/location, category, location, then pharmacy). When no low-stock threshold is configured, the dashboard clearly shows that the count is not set instead of inventing a value.
- The default eleven categories are seeded for existing pharmacies and automatically added for newly created pharmacies. Category CRUD and medicine counts are Admin-only.
- Medicine catalog writes are Admin-only, validated on the server, and constrained by pharmacy/category and barcode uniqueness. Inventory uses the atomic `add_stock` function; received quantities are derived from receipt movements, while batch records and purchase prices are Admin-only.

The migrations have **not** been applied. After reviewing them and receiving approval:

1. Install the Supabase CLI, authenticate with `npx supabase login`, and link the intended project with `npx supabase link --project-ref <PROJECT_REF>`.
2. Review the pending SQL using `npx supabase db push --dry-run`.
3. Apply only after explicit approval with `npx supabase db push`.

Do not put database credentials or service-role keys in source files. The `create_pharmacy` database function assigns the authenticated caller as the initial Admin; an authenticated user without an active pharmacy membership can provision the first tenant at `/setup-pharmacy`. Follow [the database setup guide](supabase/README.md) before onboarding users.
