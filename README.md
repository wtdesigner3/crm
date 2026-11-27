# CRM Platform (`next-dash`)

A Next.js + MongoDB/Mongoose CRM platform with RBAC, Contacts/Companies/Leads/Deals pipelines, Activities & Field Visits, Global Search, Quotes/Invoices/Payments, Tickets & SLAs, Workflows, Audit Logging, Email Hub, Website Intelligence (Funnels, Heatmaps, Session Replay), Lead Scoring, File Attachments, and Custom Report Builder.

## Fresh Checkout Setup

1. Install dependencies (from `NextDashoard/next-dash`):

```bash
npm install
```

2. Create `.env.local` from `.env.example` and configure your secrets and database URIs:

```bash
cp .env.example .env.local
```

Required database variables:
- `MONGODB_URI` / `MONGO_URI`: primary development database (for example `.../crm_database`).
- `MONGODB_URI_TEST`: **dedicated isolated test database** whose database name ends with `_test` (for example `.../crm_database_test`). Tests will refuse to run and abort immediately (`exit 1`) if `MONGODB_URI_TEST` is missing or points to `crm_database`.
- `NEXT_PUBLIC_BASE_URL=http://localhost:3000` (in test mode, `CRM_TEST_MODE=1` and `tests/lib/testGuard.mjs` override `NEXT_PUBLIC_BASE_URL` to `http://127.0.0.1:3100`).
- Test-mode email safety: when `CRM_TEST_MODE=1`, `NODE_ENV=test`, or the active DB ends with `_test`, `sendEmail` forces mock mode regardless of `MOCK_EMAIL` and refuses live Resend API calls.

3. Build the production bundle (required before running `next start` or the full test suite):

```bash
npm run build
```

4. Start the normal development/production server on port `3000` (connects to `MONGODB_URI`):

```bash
npm run dev
# or after npm run build:
npm start
```

Open [http://localhost:3000](http://localhost:3000).

---

## Running the Automated Test Suite (Isolated `crm_database_test` on Port `3100`)

Every test suite enforces strict isolation via `tests/lib/testGuard.mjs`, `src/app/lib/config.js`, and `GET /api/health`:
- Tests run their HTTP server on dedicated port **`3100`** (`http://127.0.0.1:3100`) so they can run side-by-side with the normal dev/prod server on port **`3000`**.
- Tests only connect to `MONGODB_URI_TEST` (`CRM_TEST_MODE=1`).
- In test mode, `NEXT_PUBLIC_BASE_URL` is automatically overridden to `http://127.0.0.1:3100` (if unset or pointing at `:3000`), and `sendEmail` forces mock mode and refuses live Resend sends regardless of `MOCK_EMAIL`.
- Before executing HTTP assertions, suites verify `GET http://127.0.0.1:3100/api/health` returns `database: "*_test"` and `testMode: true`.
- If port `3100` is currently serving `crm_database` (`testMode: false`), or if any test target points to `:3000`, the runner and suites **abort immediately** without touching the database.

### Option A: Auto-Managed Test Server (Recommended — runs alongside dev server on port `3000`)

Make sure `npm run build` is up to date (you can keep your dev server running on port `3000`), then run:

```bash
npm test
# equivalent to:
node tests/run_all_tests.mjs
```

What `node tests/run_all_tests.mjs` does:
1. Checks `http://127.0.0.1:3100/api/health`. If nothing is listening on port `3100`, it automatically spawns `npx next start -p 3100` with `PORT=3100`, `NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3100`, `CRM_TEST_MODE=1`, and `MONGODB_URI=$MONGODB_URI_TEST`.
2. Seeds baseline roles, default sales pipeline, and test admin user in `crm_database_test` if missing.
3. Snapshots document counts across all collections before and after running all 24 suites (`Phases 1–16`), failing if any suite leaves a net non-zero collection delta.
4. Stops the managed test server on exit.

### Option B: Manually Starting the Test-Mode Server on Port `3100`

Use this when running individual suites (e.g., `node tests/phase16_test.mjs`) or debugging tests:

1. Build if source files changed:
   ```bash
   npm run build
   ```
2. Start the Next.js server in **test mode** on port **`3100`**:

   **PowerShell (Windows):**
   ```powershell
   $env:CRM_TEST_MODE="1"
   $env:PORT="3100"
   $env:NEXT_PUBLIC_BASE_URL="http://127.0.0.1:3100"
   npx next start -p 3100
   ```

   **Bash / macOS / Linux:**
   ```bash
   CRM_TEST_MODE=1 PORT=3100 NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3100 npx next start -p 3100
   ```

3. Confirm the server is isolated to the test DB:
   ```bash
   curl http://127.0.0.1:3100/api/health
   # Expected: {"ok":true,"database":"crm_database_test","testMode":true,"port":3100,"baseUrl":"http://127.0.0.1:3100"}
   ```
4. In a second terminal, run the full suite or a single suite:
   ```bash
   node tests/run_all_tests.mjs
   # or an individual suite:
   node tests/phase16_test.mjs
   ```

---

## Ad-Hoc Maintenance & Migration Scripts Safety Rule

All ad-hoc scripts that delete or update records default to **dry-run mode**, print affected `_id`s, and require `--confirm` before modifying any database documents. Any script that matches fixture records by title or name (`tests/cleanup_leftovers.mjs`, `scripts/verify_bug_fixes.mjs`, `scripts/setup_real_browser_site.mjs`, `scripts/run_live_browser_recording.mjs`, `scripts/test_search_api.mjs`, `scripts/verify_group_c_live.mjs`, `scripts/verify_live_http.mjs`) **refuses to run against non-`_test` databases** unless explicitly run with `CRM_TEST_MODE=1`:

- `node scripts/merge-duplicate-stage.mjs` (dry-run stage merge preview; pass `--confirm` to apply and save a rollback manifest, or `--rollback <manifest.json> --confirm` to revert)
- `CRM_TEST_MODE=1 node tests/cleanup_leftovers.mjs` (refuses non-`_test` DBs; dry run by default; pass `--confirm` to delete matched test deals)
- `node src/scripts/backfill_lead_scores.mjs` (pass `--confirm` to update)
- `node src/scripts/backfill_quote_leads.mjs` (pass `--confirm` to update)
- `CRM_TEST_MODE=1 node scripts/setup_real_browser_site.mjs` (refuses non-`_test` DBs; pass `--confirm` to replace sites)
- `node seed_works.mjs` (pass `--confirm` to re-seed)
