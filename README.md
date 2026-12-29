# Earth Event Atlas

Explore [NASA EONET](https://eonet.gsfc.nasa.gov/docs/v3) records on a map and timeline, inspect source reports, save events and compare two records. This independent project has no NASA affiliation or endorsement.

Next.js reads a PostgreSQL mirror through Prisma. Only the importer contacts EONET. Saved and Compare use browser storage, with a warning and session-only selections if storage fails.

## Local setup

Use Node 26.7.0 from `.nvmrc`, npm 12.0.2 and PostgreSQL 16. The example URL matches the included Compose service. Keep an existing `.env.local` if you have one.

```bash
nvm use
cp -n .env.example .env.local
docker compose up -d postgres
npm ci
npm run db:deploy
npm run eonet:sync
npm run dev
```

Open [localhost:3000](http://localhost:3000). Install includes dev dependencies and generates Prisma Client. Run `npm run db:generate` after schema edits. Use `npm run db:migrate` to create development migrations.

Next, Prisma and import scripts read the environment and Next env files, including `.env.local`. Shell variables take priority. Database operations require an explicit PostgreSQL URL. Avoid printing or committing credentials.

## Updating the mirror

- `npm run eonet:sync` reads categories, recent observations across all statuses (30 days by default) and open events over 365 days. It also checks up to 20 absent active IDs per successful pair of windows. Closure must be confirmed by EONET.
- `npm run eonet:backfill` imports history in 31-day UTC windows beginning at `EONET_BACKFILL_START` (default 2018-01-01). Run this as a separate long-running job. A historical run does not advance the current-data timestamp.
- Windows reaching 1,000 events are split by date and then by category. A full single-day category remains an incomplete run. IDs are deduplicated within a batch. A versioned fingerprint skips unchanged records. Related data is replaced in transactions of up to 25 changed events.
- Zod checks response structure, dates, source URLs and record shapes before normalization. An invalid record logs its ID and reason, counts as rejected and makes the run incomplete. Invalid point coordinates produce no map marker. A genuinely empty event array is valid.
- `EONET_API_BASE_URL`, `EONET_SYNC_RECENT_DAYS`, `EONET_REQUEST_DELAY_MS` and `EONET_MAX_RETRIES` are optional. Defaults are in [.env.example](.env.example). Requests have a 15-second attempt timeout and a 60-second retry budget. Network errors, 429 and server errors can be retried.
- A shared database lease excludes overlapping imports and expires after five minutes without renewal. CLI failures and incomplete batches exit nonzero. Inspect `SyncBatch` and its `SyncRun` rows for window boundaries, actual attempts and committed counts. Rerun the same command after correcting the cause.

## HTTP contracts

| Route | Behavior |
| --- | --- |
| `GET /api/events` | Compact `results`, `count`, `page`, `pageSize`, next and previous page, range and source. Page one adds `summary` with mirror size, count without coordinates and sync status. |
| `GET /api/events/points?offset=250` | Same filters and order, up to 3,000 compact records per call. Follow `nextOffset` until null. |
| `GET /api/events/:id` | Record, event-specific sources and full observation history, newest first. |
| `GET /api/events/timeline?bucket=day` | Distinct event counts within each UTC day, week or month, limited to the selected interval. |
| `GET /api/sync/status` | Latest incremental status, last fully successful update, stale flag and a public error code. A missing update or a gap above 26 hours is stale. |
| `GET /api/cron/eonet-sync` | Bearer authentication only. Missing or incorrect secret returns 401, busy returns 409, incomplete upstream work returns 502. |

List, points and timeline support `from` and `to` as inclusive UTC dates (2018 onward), `category` by ID, `status` of `all`, `active` or `closed`, `search` up to 200 characters and `sort` of `newest`, `oldest`, `title` or `category`. Results use the last actual observation inside the interval. Each preset includes today. The default is 90 days. Page numbers start at 1 and the default limit is 250, maximum 1,000. Invalid dates and pagination return 400.

**Client migration.** Use `results` and `count` in place of `items` and `total`. Read `summary.sync` on page one or request sync status separately. Fetch details by ID and time buckets from the timeline endpoint. The former severity sort and public sync POST were removed. Check other API consumers before rollout.

## Release and recovery

If Explore fails after deploying the mirror changes, check `npx prisma migrate status` in the release environment with the target `DATABASE_URL`. The original schema lacks `SyncBatch` and `EventSource.urls`. Until the migrations below run, Explore can read existing records and their original source links, but sync is unavailable. The status endpoint returns 503 and the list marks freshness as unknown. Applying the migrations restores normal reads without a restart.

1. Set `DATABASE_URL` for both Preview and Production in Vercel. Use separate values for each environment to isolate their data. If you share a value, both deployments access the same database. The build runs without automatic migrations.
2. Back up the target database, pause older importers and run `npm run db:deploy` with `DATABASE_URL` pointing to that target in a trusted release job. Both new migrations preserve the old provider column and reconstruct per-event URL arrays from `Event.raw.sources`, including missing associations.
3. Run `npm run db:verify-sources` before switching readers. Review `missing` for records without usable raw URLs. `mismatched` indicates different source/link sets and returns a nonzero exit code. Recover affected raw data from EONET before proceeding. Never use a provider's shared URL as a replacement.
4. Build and deploy with `npm run build`. Reimport history to refresh derived coordinates on older records, then run incremental sync and verify sources and freshness again. Schedule the backfill outside the cron window.
5. Set a long, random, server-only `CRON_SECRET` for [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs). The schedule in [vercel.json](vercel.json) is daily at 02:00 UTC. A missing secret disables HTTP sync. Keep it out of URLs and client variables. Use a server-side scheduler that sends `Authorization: Bearer <CRON_SECRET>`. Monitor non-2xx responses and stale data.

## Maps

Hybrid uses [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) with [MapLibre demo vectors and fonts](https://github.com/maplibre/demotiles). Atlas mode hides imagery. For public deployments choose a provider with suitable usage rights and capacity. Confirm [Esri attribution requirements](https://developers.arcgis.com/terms/attribution/) and applicable service terms. Set `NEXT_PUBLIC_MAP_STYLE_URL` at build time for a custom MapLibre style with its own source attribution. Only public browser credentials belong in the style. A custom style disables the built-in mode selector.

## Verification

```bash
npm run lint
npm run typecheck
TZ=UTC npm run coverage
TZ=Asia/Tbilisi npm run test:run
TZ=America/New_York npm run test:run
npm audit
```

Integration and browser tests **delete and reseed test data**. Use dedicated, disposable local databases. Create these once with the local Compose service running.

```bash
docker compose exec -T postgres createdb -U postgres atlas_test
docker compose exec -T postgres createdb -U postgres atlas_e2e
TEST_DB=postgresql://postgres:postgres@127.0.0.1:5432/atlas_test
E2E_DB=postgresql://postgres:postgres@127.0.0.1:5432/atlas_e2e
DATABASE_URL="$TEST_DB" npm run db:deploy
ATLAS_TEST_DATABASE_URL="$TEST_DB" npm run test:integration
DATABASE_URL="$E2E_DB" npm run db:deploy
DATABASE_URL="$E2E_DB" npm run build
npx playwright install --with-deps chromium --only-shell
ATLAS_TEST_DATABASE_URL="$E2E_DB" npm run test:e2e
```

Playwright starts a production server on port 3100, seeds 1,001 records and intercepts third-party tiles. It uses Chromium in Asia/Tbilisi against a UTC server. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` only for a custom browser. The [verification workflow](.github/workflows/verify.yml) uses a separate PostgreSQL service.

The workflow also runs `tests/pre-migration.test.ts` against a disposable `atlas_legacy` database with just the initial migration to exercise reads during a rolling upgrade.

See the [original project audit](docs/audit/2026-12-29/README.md) and [implementation checks](docs/audit/2026-12-29/implementation.md).
