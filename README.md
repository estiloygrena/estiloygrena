# Estilo y Greña

See the [production checklist](docs/checklist-produccion.md), [screenshot gallery](docs/evidencia.html), [activation and tests](docs/production-readiness.md), [audit](docs/integrations-audit.md), [lifecycle](docs/booking-lifecycle.md), [Orders](docs/mercado-pago-setup.md) and [WhatsApp](docs/whatsapp-setup.md) before enabling either provider.

## Complete local preview

```sh
npm ci
npm run demo
```

Open **http://127.0.0.1:3101**. The preview starts a local PostgreSQL process, applies the schema migrations and loads demo services, prices, barbers, schedules and sample appointments. It keeps local changes in `.estilo-demo/` between runs. Use **Ctrl+C** to stop the preview. The embedded database requires a platform supported by `embedded-postgres` and a non-root account on Linux.

- Open `/admin/login` with user `demo` and password `estilo-demo-local`. These credentials apply to this local preview.
- To try a payment, reserve **Corte de cabello** or **Tinte**, choose **Simular pago en línea** and select approved, pending, rejected or expired in the simulator. Use the private appointment link to retry a payment, reschedule or cancel. The admin **Pagos** screen shows the simulation and can reconcile it against the local ledger.
- Uploads in **Galería** use the same image validation and preserve color. Demo uploads are stored in local PostgreSQL. The 14 original photographs are available from the bundled image library, and the demonstration preserves owner control over which style each photograph represents.
- The launcher supplies `DEMO_MODE=true`, the local database connection, app origin and local administrator settings. Set `DEMO_PORT` only to change the web port. Set `DEMO_DATABASE_URL` only to opt into an existing local database named `estilo_demo` or `estilo_demo_<suffix>`. `npm run db:seed:demo` initializes the demo and exits, preserving edited catalog entries. No cloud credentials are needed.
- With `DEMO_MODE=true` and no database while running `npm run dev`, visitors can read the example catalog and use the homepage map. Reservations, payment simulation, uploads and admin changes require the local database.

Demo pages are excluded from indexing. The production build and hosted deployments leave preview mode inactive. PostgreSQL checks reject demo payments and demo media in ordinary databases. `npm run test:e2e:demo` uses a separate local database so it can exercise the preview without changing your catalog.

A Spanish-language site and appointment system for an independent barbershop in Guadalupe, Nuevo León. The public site includes the original fourteen haircut photographs, an accessible portfolio, service information and location. Customers can book and manage appointments without an account. The owner manages services, staff, schedules, media and payments at `/admin`.

## Development

Use Node.js 22.12 or later and npm. On Windows, run `npm.cmd` if PowerShell blocks the `npm.ps1` shim.

```sh
npm ci
npm run db:generate
npm run dev
```

Open `http://localhost:3000`. Without a database the public site uses the verified business details and local photographs. The calendar shows that availability cannot be retrieved. For an interactive test with sample data, use the complete local preview above.

For normal development, use the existing `.env` or create one from `.env.example`. Set the connection strings and administrator credentials. For a local PostgreSQL database, use the same connection string for both database variables or leave the direct variable empty. For Neon, use the pooled runtime connection string and the matching direct migration connection string.

```sh
npm run db:migrate
npm run db:init
```

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` directly in private configuration. In local dotenv files, quote passwords containing spaces or `#`. The npm launch scripts read `$` literally. In Vercel, paste the password value itself in the environment settings. Generate `AUTH_SECRET` independently with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`. Restart or redeploy after changing the values and visit `/admin/login`.

Initialization adds default business settings and registers the original local gallery entries without overwriting changes. The opening hours migration adds the approved weekly schedule to an unconfigured database. The administrator configures barbers, their hours, eligible services, and when public booking opens.

The existing Neon installation uses `DATABASE_SCHEMA=estilo`. Public booking is open with payment at the shop, 30-minute start times and a single editable resource, **Estilo y Greña**. The resource inherits the business hours. Services require a published listing, a fixed price, an eligible payment method and an active assigned resource to appear in the booking form. `npm run db:open-booking` is the one-time initialization command for this imported installation. A completion record keeps repeated runs from reopening reservations or overwriting later edits. It is separate from development startup and deployment.

## Architecture

- Next.js App Router uses server-rendered pages for public and admin data. Calendars, gallery controls and booking forms use targeted client components. The layout applies a per-request script nonce. The public content cache is keyed by database and invalidated on edits. Appointment and availability responses use `no-store`.
- Prisma connects through a small PostgreSQL pool. Deploy with a Neon pooler URL for server traffic and use the direct URL for migrations. Database sessions use UTC. Public booking and administrative scheduling both apply `America/Monterrey` and display dates and currency in `es-MX`.
- Reservation creation, cancellation, rescheduling, payment confirmation and schedule edits use a common PostgreSQL transaction lock. The server uses the configured 15-, 30- or 60-minute start interval. PostgreSQL validates the local quarter-hour grid and stored service duration and excludes overlapping occupied periods for each barber, including preparation and cleanup. Public and administrative calendars use the same availability rules. Expired holds release their slots before reuse.
- The price, duration, preparation time, cleanup time and required online amount are saved with each appointment. Booking references are random and private management tokens are stored as hashes. The application checks customer policy windows server-side and audits booking and administrative changes.
- New online bookings use redirected Mercado Pago Checkout Pro through manual Orders when explicitly enabled. POST /webhooks and the historical alias share one signed event queue. Pre-existing Preferences and embedded Orders retain separate settlement paths. Database jobs deliver authorized WhatsApp notices and reconcile outstanding orders.
- The server derives a keyed credential digest from the owner username and password. Administrator cookies are signed and backed by hashed, expiring session records. Password rotation invalidates previous sessions. Signing out revokes the stored session. Availability requests for changes carry the management token in a request header. Public routes keep working from local content when the database is unavailable. Booking and admin writes still require PostgreSQL.
- R2 stores only public media. Sharp decodes images, enforces pixel and file limits, removes metadata and converts to WebP while preserving color. A replacement is published only after upload and a successful database write.

### Database migrations

| Migration | Change |
| --- | --- |
| `202612060001_init` | Tables, relations, payment ledger, indexes and audit records |
| `202612060002_invariants` | `btree_gist` overlap protection, amount and duration checks, immutable appointment snapshots and lifecycle checks |
| `202612060003_utc_sessions` | Sets UTC as the dedicated application database's default time zone |
| `202612060004_booking_choice` | Per-service in-shop alternative and public terms acceptance timestamp |
| `202612060005_reconciliation` | Last successful reconciliation on hosted payment attempts |
| `202612060006_audit_integrity` | Revocable admin sessions, refund balance snapshots and a database guard for new and moved appointment intervals |
| `202612060007_public_catalog` | Editorial haircut and service catalog |
| `202612060008_demo_payment_isolation`, `202612060009_demo_media_isolation` | Database guards for demo payments and media |
| `202612060010_business_hours` | Owner-approved weekly hours |
| `202612090011_service_durations` | Preserves 30- and 90-minute services with starts still on the hour |
| `202612090012_operational_calendar` | Configurable starts and buffers, inherited business hours, media captions and featured photos, barber photos, and explicit related haircuts |
| `202612160013_orders_notifications` | Official location, card orders, pending events, consent, notification jobs and delivery receipts |
| `202612300014_checkout_pro` | Optional full payment, frozen checkout terms, hosted links, disputes and service revisions |

Run `npm run db:migrate` with a role that owns the dedicated application database and can enable `btree_gist`. Reconnect the application pool after the UTC migration. To verify the configuration on a new connection, run `SHOW TimeZone;` and expect `UTC`. Run `npm run db:migrate:dev` only on a development database when authoring a migration. Review migration SQL and verify it on a Neon branch before applying it to production.

After migration 006, owners sign in again to establish a revocable session. The migration keeps appointments, customer links, existing refunds and business configuration intact.

The imported Neon installation uses `DATABASE_SCHEMA=estilo`. Its original tables and migration history remain in `public`. `npm run db:import:legacy` verifies the known source migration checksums, checks for unmapped bookings and payments, imports into an empty target, and records its completion. A repeated run leaves edited content intact. Fresh installations use `public` by default.

### Environment variables

| Variable | Required and where to get it |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Optional. Set an origin with no path, query, or fragment to override the default. Use HTTPS on Vercel. |
| `DATABASE_URL` | Required for booking and admin. In **Neon → Connect**, select the branch, role and database, enable **Connection pooling**, and copy the URI. |
| `DATABASE_URL_UNPOOLED` | Required when running migrations against Neon. In the same **Connect** dialog select the same branch, role and database with pooling off. Local PostgreSQL can use `DATABASE_URL` alone. |
| `DATABASE_SCHEMA` | Server-only. The imported Neon `neondb` uses `estilo` on Vercel Production. Set `estilo` explicitly when connecting to the imported database from a local terminal. Fresh installations use `public` by default. |
| `AUTH_SECRET` | Required for booking and admin. Generate it locally with the command above. Use a different secret per environment. |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Private server-only values required for admin access. Choose the owner username and password. |
| `DEMO_MODE` | Development-only. Leave `false` for real data. `npm run demo` supplies its own isolated configuration. |
| `MERCADO_PAGO_CHECKOUT` | Leave blank until the provider and one-minute jobs have been verified. Set `pro_orders` to allow new hosted orders. |
| `MERCADO_PAGO_PUBLIC_KEY` | Used only by the historical sandbox adapter. Redirects and status checks require no browser key. |
| `WHATSAPP_*` | Optional server credentials and switches. See .env.example and docs/whatsapp-setup.md. |
| `MERCADO_PAGO_MODE` | Required for online payments. Set `sandbox` in test and `production` for an approved live deployment. |
| `MERCADO_PAGO_ACCESS_TOKEN` | Required for online payments. In **Mercado Pago Developers → Tus integraciones → application → Credenciales de prueba / producción**, copy the server-side **Access Token**. |
| `MERCADO_PAGO_MERCHANT_ID` | Required for online payments. Use the numeric seller **User ID** shown in the app's integration details for production, or the seller account’s User ID under **Cuentas de prueba** for sandbox. It must match the Orders API’s `user_id`. |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Required for online payments. Save the webhook in the matching environment under **Tus integraciones → application → Webhooks**, then reveal its signing secret. |
| `R2_ACCOUNT_ID`, `R2_BUCKET_NAME` | Required for R2 uploads. In **Cloudflare → R2 Object Storage → Overview**, copy the account ID and the bucket name. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Required for R2 uploads. Use **R2 → Manage API Tokens**. Create an **Object Read & Write** token scoped to this bucket and copy the two S3 credentials. |
| `R2_PUBLIC_BASE_URL` | Required for R2 uploads. In the bucket’s **Settings → Custom Domains**, attach a dedicated public HTTPS hostname and use its root URL. Set it before building. |
| `CRON_SECRET` | Required for scheduled jobs. Use a separate random secret of at least 32 characters for maintenance, order reconciliation and delivery. |

Set `NEXT_PUBLIC_APP_URL=https://www.estiloygrena.com` in Production. Use a separate public HTTPS Preview origin for sandbox returns. Canonicals and the sitemap always use the production host. Keep **Enable access to System Environment Variables** enabled. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)

Set separate credentials and databases for local, preview and production. Vercel Production accepts `estilo_production` for fresh installations or the imported `neondb` with `DATABASE_SCHEMA=estilo`. Vercel Preview requires `estilo_preview`; give it a separate database and bucket without copied customer records. Production payment tokens are restricted to Vercel production. Keep all credentials out of source control and server logs. Rotate credentials by replacing the environment values and redeploying. Rotating the owner credential or `AUTH_SECRET` invalidates admin sessions. Existing customer links remain valid because their hashes remain in the database.

[Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables) · [Neon pooled connections](https://neon.com/docs/connect/connection-pooling) · [Mercado Pago integration details](https://www.mercadopago.com.mx/developers/en/docs/checkout-pro-preferences/additional-content/your-integrations/application-details) · [R2 credentials](https://developers.cloudflare.com/r2/api/tokens/)

### Cloudflare R2

1. Create a public-media bucket and attach a dedicated HTTPS custom domain. Scope an R2 API token to object reads and writes for that bucket. Configure the five R2 variables before building.
2. In Galería, upload JPEG, PNG or WebP files up to 3.7 MB each. Provide alt text and set the portfolio order and focal points. The collage always includes the fourteen original photos. You can apply new crops to the originals or add selected uploads.
3. Optionally run `npm run media:migrate` with the database and R2 configured. The script uses a hash of each original as its object key, keeps the original local paths available and leaves existing replacements in place.
4. Unreferenced files older than 24 hours can be cleaned from Galería or by the daily cron. Keep private records and exported reports outside this bucket. Use a different bucket for preview media.
5. `npm run media:verify` writes a uniquely named temporary WebP through the storage adapter, checks the public HTTPS URL, and deletes the temporary object after checking its ownership metadata. The imported gallery continues to reference the original R2 objects and keeps bundled fallbacks.

[Cloudflare R2 S3 setup](https://developers.cloudflare.com/r2/get-started/s3/) · [Cloudflare R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)

### Mercado Pago and WhatsApp

Use [Checkout Pro via Orders](docs/mercado-pago-setup.md) for new payments. Configure [Cloud API and scheduled jobs](docs/whatsapp-setup.md) before enabling notifications. The daily maintenance cron alone is insufficient.

### Owner setup

1. Open **Configuración** and verify the business identity, links, address and location. The site uses the official logo artwork in `public/images/logo/`, with white and black versions derived from `logo.png`.
2. Use **Horarios** to set recurring hours, split a weekday around a break, or add an exceptional day. A barber can inherit the shop schedule or use a custom weekly schedule with separate exceptions. Add absences and vacations as blocks, either in **Horarios** or from **Calendario**. Review any affected confirmed appointments and resolve them individually.
3. Review and publish the privacy notice and booking terms with the responsible business owner or Mexican legal counsel. Specify the data controller's legal name and address, privacy request contact and procedure, uses, transfers, retention, applicable choices, notification of changes, and approved cancellation and refund rules. The initial text is an editable draft. See the current [Ley Federal de Protección de Datos Personales en Posesión de los Particulares](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf).
4. In **Configuración**, set the start interval, booking window, minimum notice, preparation and cleanup times, hold duration and cancellation or rescheduling cutoffs. Enable the approved payment methods and use **Aceptar nuevas reservaciones en línea** to control new appointments. Existing customers can manage appointments within the applicable policy. In the calendar's day view, choose an available time to prefill a manual appointment. Open the appointment to manage its status and record cash received.

## Testing

Run `npm run test:isolated` for a temporary embedded PostgreSQL upgrade and Vitest run. Use `npm run test:isolated -- --browser` for a separate local database, Next production build and Playwright run.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm audit
npx playwright install chromium
npm run test:e2e
```

Vitest runs domain and image-validation tests by default. Set `TEST_DATABASE_URL` to a dedicated migrated PostgreSQL database named `estilo_test` to exercise the database constraint, races and mocked payment synchronization. Playwright starts a production build and tests the public layout using Chromium. Set `PLAYWRIGHT_DATABASE_URL` to a dedicated migrated `estilo_e2e` database to include booking, checkout and administration. These suites insert synthetic data. Keep their databases separate from development, preview and production. Tests use a local provider double. Passes do not verify real Mercado Pago, Neon or R2 accounts.

Playwright artifacts are in `test-results/`. The suite checks public layouts at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px, captures public and administration screenshots at the four audit widths, and runs axe-core against the rendered mobile views. Top-level performance targets are LCP below 2.5 s, CLS below 0.1 and INP below 200 ms. Measure them with the deployed site and representative devices and networks.

### Managing the public catalog

- **Cortes** defines editorial haircut styles. The catalog migration creates the nine known style names and leaves descriptions, photos and service relationships open for the owner to configure.
- **Servicios** defines prices, duration, eligible barbers, consultation-only services and how customers pay. Add descriptions, preparation instructions and related styles in the same editor.
- Set a cover and gallery photographs from the existing library or upload through **Galería** once R2 is configured. Open **Vista previa** to review saved content as an administrator. Activate the entry to publish it and include it in the sitemap. Editing a published web address changes that entry’s URL.

## Deploy on Vercel

1. Use separate Neon Preview and Production databases. Configure Preview with a database named `estilo_preview`. For this existing catalog, configure Production with the migrated database and `DATABASE_SCHEMA=estilo`. Copy the matching pooled and direct connections.
2. Follow the [release and rollback procedure](docs/production-readiness.md). Back up first. Check the target branch and schema with `npx prisma migrate status`. Apply migrations 13 and 14 only with approval. Use `db:init` only for a brand new installation.
3. Configure the Next.js preset at the repository root, Node.js 22.x, `npm ci` and `npm run build`. Enable system environment variables and use separate Preview and Production credentials. Confirm the linked Vercel project, canonical domain and plan.
4. In Preview, test the public routes, owner login, media, local bookings and [Checkout Pro acceptance checklist](docs/mercado-pago-setup.md) with synthetic data and official test credentials.
5. Schedule authenticated GET /api/jobs every minute. Preserve daily /api/maintenance. Confirm actual deliveries and the registered POST https://www.estiloygrena.com/webhooks before opening online payments. With approval, enable one service at a time. Leave MERCADO_PAGO_CHECKOUT empty during rollout until verified.
6. Run `npm run social` to rebuild both social cards, crops and icons. Review [route coverage, screenshots and release evidence](docs/release-2026-12-30.md).

### Backup, recovery and troubleshooting

- Enable a Neon backup/restore window suitable for business needs. Before schema changes, restore a backup into a separate branch and verify appointments, service snapshots, payment attempts and the exclusion constraint. Keep a separate media backup or R2 export. Keep approved backup retention aligned with the privacy policy.
- **Reservations are shown as closed.** This means the database returned a disabled booking setting. Check the booking toggle in Configuración. If the calendar says availability could not be retrieved, open Vercel Runtime Logs and filter for `booking.read` or `booking.availability`. Verify the Production pooled Neon URL, schema `estilo` for the imported database, migrations and `AUTH_SECRET`. Environment changes take effect on a new deployment.
- **New bookings conflict or times appear shifted.** Verify schedules and closures in Horarios. Check that the PostgreSQL session time zone is UTC and the app is using the intended database. Avoid editing appointment rows directly. 
- **Mercado Pago returns and the booking is still pending.** Check webhook delivery and signature configuration, then use the appointment's reconciliation action. An approval after expiration belongs in the manual reconciliation queue. No automatic refund is issued.
- **Admin login fails.** In the Vercel project, verify that `AUTH_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` are scoped to Production. Enter the password as its literal value in Vercel and redeploy after corrections. Open the production domain’s `/admin/login` in a private window, enter the credentials, then reload the dashboard and open Calendario to verify session persistence. Runtime Logs identify configuration, origin, rate-limit database and session failures under `auth.*`.
- **Media uploads fail.** Check R2 credentials, the custom hostname, allowed file types and dimensions. Redeploy after changing the public media hostname so the Next.js image allowlist picks it up.
