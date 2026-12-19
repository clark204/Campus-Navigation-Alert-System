# Pre-deployment review: CNAS-web (and the /api the mobile app uses)

First reviewed 2026-11-18 (review only, nothing changed). **Updated 2026-11-28** for the first deployment on Repohive
Cloud (https://tcc-mapsafe.online), covering everything added since: phone push (Expo), the admin and portal API for
the app, help request tracking, QR codes, the app download prompt, facing navigation and toasts. This update also
fixed the open High items and the production setup in code (section 6). The step-by-step deployment is in
[deploy-checklist.md](deploy-checklist.md).

## Summary

**Safe to deploy? Yes, once the checklist is followed** and the instructor has set the web root, the queue worker or
cron, and the upload limits (checklist, step 3). There is no open High item.

- All four High items from 2026-11-18 are fixed: the seeded test login (#1), the alert cache cleared before commit
  (#2), registration blocked by the shared campus IP (#3) and password recovery (#4, fixed 2026-11-21).
- The proxy setup (#5) is now set in `.env` (`TRUSTED_PROXIES`), with a System status check that says which value
  the server needs, and the app only answers its own host name in production (`trustHosts`).
- The new features add no High risk. The new admin API is behind the same admin checks as the web; uploads, QR codes
  and the download link are admin-only or rebuilt on the server.
- Fixed later the same day, at your request: the dependency patches (#9, `composer audit` is now clean), the public
  push-token route (#24: limits, a daily cap on new guest phones, pruning) and rate limits on every admin API route
  (#27).
- Then the last small risks: a temporary password now blocks the app's API like the web (#27), a linked phone's push
  token can't be taken over or deleted by anyone else (#33), and System status plus the dashboard warn about failed or
  stuck background jobs (#34).
- What is left is either Medium work after launch (privacy notice, concern retention, polling load, the host's upload
  limits) or a Low risk accepted on purpose, each with its reason in section 7.

Checks on 2026-11-28 (after those fixes): see table 1.

## 1. Results of the checks (2026-11-28)

| Command | Result |
| --- | --- |
| `php artisan test --compact` | Passed: 1050 tests, 5162 assertions, 68 s (after the last round; the 1018 tests before it also passed right after the composer update). |
| `npm run test:js` | Passed: 332 tests, 86 suites, 0 failed. |
| `npm run build` | Built in 1.7 s. Same warning as before: chunks over 500 kB (`maplibre-gl` 1,028 kB / 273 kB gzip, `index.module` 630 kB / 162 kB gzip). New: `jsQR` 130 kB / 48 kB gzip, a separate chunk loaded only when the QR scanner opens. |
| `vendor/bin/pint --test` | Passed. |
| `php artisan route:list --except-vendor` | 221 routes (112 on 2026-11-18), no errors. |
| `config:cache`, `route:cache`, `view:cache`, `event:cache` | All work (each cleared again separately afterwards, so the dev database cache was not flushed this time). No `env()` outside `config/`. |
| `npx tsc --noEmit`, `npx expo lint` (CNAS-mobile) | Clean. |
| `composer audit` | **No advisories** after `composer update "symfony/*" laravel/framework --with-dependencies` (31 patch and minor updates inside the existing constraints: laravel/framework 13.39.0 → 13.44.1, symfony 7.4.22 → 7.4.24/25, guzzle 8.3 → 8.6, monolog, league/uri, phpdotenv…). Only `composer.lock` changed. Before: 14 advisories in 6 packages. |
| `npm audit --omit=dev` | Unchanged: 1 critical, maplibre-gl ≤ 6.4.0 `DOM.sanitize()` XSS. Not reachable here (#9). Nothing for `jsqr`. |

## 2. Findings (most serious first)

Status: **Fixed** (with the date), **Open**, or **Accepted** (a decision, documented).

### High

| # | Area | What was wrong | Status |
| --- | --- | --- | --- |
| 1 | Seeders | `DatabaseSeeder` always created `test@example.com` / `password`, and failed with `--no-dev` (Faker). | **Fixed 2026-11-28.** The test student is only created when `APP_ENV=local`, once. `DatabaseSeeder::PRODUCTION_SEEDERS` lists what production runs. Tests: `Seeders/DatabaseSeederTest`. The checklist still runs the named seeders one by one. |
| 2 | Alerts, cache | `alerts.current` was cleared before the transaction committed, so a poll in between could cache the old state forever (missed alert, or the alarm after "All clear"). | **Fixed 2026-11-28.** `Alert::forgetCurrent()` clears it with `DB::afterCommit`, and the cache now lives at most 60 s (`CURRENT_CACHE_SECONDS`) as a safety net. Test: `AlertBannerTest::test_a_poll_before_the_commit_does_not_keep_the_old_state_cached` (fails on the old code). |
| 3 | Rate limits | `register` and `register-cor` allowed 5 a minute and 20 an hour per IP; campus Wi-Fi is one IP. | **Fixed 2026-11-28.** Per student instead: the uploaded COR's hash (`register-cor`) or the registration draft (`register`), 5 a minute and 20 an hour each, plus a per-IP ceiling of 60 a minute (`AppServiceProvider::registrationLimits`). Tests in `RegistrationTest` and `ApiRegistrationTest` (a classmate on the same IP still gets through; the ceiling). |
| 4 | Accounts | No password recovery. | **Fixed 2026-11-21** (email codes, admin temporary password; registration.md). |

### Medium

| # | Area | File | What is wrong | What could happen | Status and fix |
| --- | --- | --- | --- | --- | --- |
| 5 | Proxies | `bootstrap/app.php`, `config/trustedproxy.php` | Every peer was trusted (`trustProxies(at: '*')`), with no trusted-hosts check. | Visitors fake their IP and skip rate limits; or, behind a proxy, everyone shares one bucket. | **Fixed 2026-11-28.** `TRUSTED_PROXIES` in `.env` (empty, `REMOTE_ADDR`, a list, or `*` for local tunnels). System status → "Visitor IP addresses" compares it with what the request shows and names the value to set. `trustHosts()` answers only the `APP_URL` host and its subdomains outside local and tests. Remaining: the Symfony patches in #9. |
| 24 | Push tokens (new) | `Api\PushTokenController`, limiter `push-tokens` | `POST /api/push-tokens` is public (guests get alerts too). It took any well-formed `ExponentPushToken[…]`, 10 a minute per token and 300 a minute per IP; DELETE took any string; tokens were never pruned. | Someone scripts thousands of fake tokens: every alert then queues extra 100-token batches to Expo, and the first alert after a flood is slower. | **Fixed 2026-11-28.** POST and DELETE: 10 a minute and 60 an hour per phone, 120 a minute per IP; both only take `ExponentPushToken[…]` / `ExpoPushToken[…]`. One IP may add 500 new guest phones a day (`cnas.push_tokens.guest_per_ip_per_day`; known and signed-in phones are always accepted, so campus Wi-Fi keeps working). Guest phones unseen for 60 days are pruned daily. Tests in `DevicePushTokenTest`. The ownership part is #33. |
| 9 | Dependencies | `composer.lock`, `package.json` | 14 PHP advisories (forwarded headers, generated URLs on another host, mailer TLS); maplibre-gl's critical XSS is in `DOM.sanitize()`, which this app never calls (no popups or `setHTML`). | Mostly theoretical with #5 fixed and `trustHosts` on; the mailer ones matter once mail goes over SMTP. | **PHP fixed 2026-11-28** (table 1; the full suite passed on the new versions before any other change). Open: the maplibre-gl 6 upgrade (breaking major), planned separately. |
| 25 | Uploads on shared hosting (new) | php.ini on Repohive | PHP's default `upload_max_filesize` is 2 MB. CORs are up to 5 MB, photos 8 MB, 360° photos 40 MB. Only the 360° upload page catches "too large"; elsewhere it is a plain 413 page. | Students with a larger COR can't register; the admin can't add photos. | Open: ask the instructor for the limits in checklist step 3 (`upload_max_filesize=40M`, `post_max_size=50M`, `memory_limit=512M`). Then check System status and one real COR. |
| 26 | Queue on shared hosting (new) | `routes/console.php`, `config/queue.php` | Push alerts and emails need a queue worker; shared hosting may not allow a 24/7 process. | No push and no email codes at all. | **Mitigated 2026-11-28:** `QUEUE_WORK_FROM_SCHEDULER=true` runs `queue:work --stop-when-empty --max-time=55` from the scheduler every minute (lock expires after 2 minutes). A real worker is still preferred (seconds instead of up to a minute). The admin is now warned when it stops (#34). |
| 34 | Failed jobs (new) | `SystemStatus` | Nothing told the admin when pushes or emails failed, or when the queue stopped. | A dead worker means no alert reaches a phone, and nobody notices until an emergency. | **Fixed 2026-11-28.** System status → "Background jobs" is red when a job failed in the last 24 hours (count + `php artisan queue:failed`) or the oldest ready job has waited over 5 minutes; the web and app dashboards show a warning while it is red. Counts only, no payloads. The fix text says `queue:flush`, never retry (a retried alert push alerts everyone again). Tests: `Admin/BackgroundJobsStatusTest`. |
| 6 | Registration (decision) | `Services/Cor/CorValidator.php` | The COR checks look only at the PDF's text, so a hand-made PDF passes. | Someone registers as another student. | Accepted (registration.md). The admin deletes such accounts on "someone used my ID". |
| 7 | Privacy | `Api\RegisterController` | The API took a COR without the consent checkbox. | App sign-ups without recorded consent. | **Fixed 2026-11-22** (`consent=1` required; `ApiRegistrationTest`). |
| 8 | Privacy | `register-page`, `partials/site-footer:75` | The notice lists less than is stored; "Privacy & transparency" is `#`. Since 2026-11-23 help requests also keep the person's live position until helped (deleted with the answer after 30 days). | The notice doesn't match the data (RA 10173). | **Fixed 2026-12-19** (`/privacy` lists everything stored, with the periods; linked from the footer and the register notice; registration.md "Privacy notice"). |
| 10 | Privacy | `concerns` | Concerns and replies are never deleted; a deleted account's concerns keep the email. | A deleted student's email and messages stay. | Open (portal.md "Not built yet"). |
| 11 | Performance | `alerts/index.js`, `/api/alerts/active`, live pages (`live-poll.js`) | Every open page and the app poll every 15 s; signed-in tabs also poll their page or the bell every 15 s (a 304 is about 5 small queries, portal.md "Live updates"). | On a small shared host, a real emergency is exactly when everyone opens the site. | Open. The cache now rebuilds at most once a minute, which costs nothing. Ask Repohive how many PHP workers the plan has; Redis later. |
| 12 | Config | `config/session.php` | `SESSION_SECURE_COOKIE` unset, `APP_NAME=Laravel`. | Cookie over http. | **Fixed 2026-11-28** in `.env.example` (`#prod`: `SESSION_SECURE_COOKIE=true`, `APP_NAME=CNAS`; the local part is `CNAS` too). |

### Low

| # | Area | What is wrong | Status and fix |
| --- | --- | --- | --- |
| 13 | Rate limits | Login is limited per login + IP only. | Open: add a per-IP cap (about 30 a minute). |
| 14 | Map cache | Same before-commit pattern as #2 for `/api/map`. | **Fixed 2026-11-28** (`CampusMap::forgetPayload` uses `DB::afterCommit`). |
| 15 | Push | `SendAlertPush` (browsers) sends every subscription in one job with 3 tries, so a retry re-sends to all. | Partly fixed: phone push is one job per 100 tokens since 2026-11-22. Browsers still one job. Run the worker with `--timeout=120`, `DB_QUEUE_RETRY_AFTER=180` (both in the checklist). |
| 16 | Uploads | Normal photos had no pixel limit (360° photos do). | **Gone 2026-12-01** (building and room photos were removed). |
| 17 | Uploads | The public COR parser has no decode memory limit. | Open: `$config->setDecodeMemoryLimit(...)` in `CorExtractor`. Rate limited. |
| 18 | Validation | Registration uses `email`, the rest `email:rfc,strict`. | Open. |
| 19 | Content | Fallback contact details are a personal Gmail and `+63 900-000-000`. | Open: fill Contact details right after deploy (checklist 4.2). |
| 20 | Error pages | Laravel's default 404/419/500/503 pages. | Open (optional). |
| 21 | Images | Street view preloads 4096 px photos. | Changed 2026-12-05: photos are kept on the device (navigation.md "Photo cache"), so each is downloaded once; on a route the way ahead is downloaded on purpose (the user asked for it), nothing on Data Saver or 2G. |
| 22 | Indexes | No index on `users.role`, `users.created_at`, `alerts.sent_at`, `concerns.created_at`. | Open; fine at today's size. |
| 23 | Tests | SQLite only. | Partly fixed: #2, #7 and the seeder now have tests. Run the suite on MySQL once before a release. |
| 27 | Admin API (new) | Most `/api/admin/*` routes and `POST /api/alerts` had no rate limit. The API also doesn't stop someone with a temporary password (`must_change_password`) the way the web portal does. | **Fixed 2026-11-28.** Every admin API route (`/api/admin/*`, alert send/edit/end/"Who is safe", the help queue) has `throttle:admin-api`, per account and per route: reads 120 a minute / 3000 an hour, changes 30 / 300, and sending an alert, deleting an account or setting a temporary password 5 / 30 (`AdminApiRateLimitTest` fails if a new admin API route lacks it). A temporary password now blocks every authenticated API route with 403 `password_change_required` except `/api/me`, `/api/logout`, the password change and "I'm safe" / "I need help"; the app shows a "Set a new password" screen right after sign-in (`ApiTemporaryPasswordTest`). |
| 33 | Push token ownership (new) | `PushTokenController`, `DevicePushToken::isHeldByAnotherAccount` | Anyone who learned a phone's Expo token could link it to their own account (getting that person's help updates, or admin reports on an admin's phone) or delete it (turning their alerts off). | Silent loss of alerts on one phone. | **Fixed 2026-11-28.** The phone remembers the app session that linked it (`personal_access_token_id`). While that session lives, only the same account may relink or delete it, or its `/api/logout` unlink it; a guest or another account gets a normal-looking 200/204 and nothing changes. Once the session ends (sign-out, expiry, password change) the link no longer protects it, so a phone signed out offline isn't stuck. Tests in `DevicePushTokenTest` (take-over, delete, sign out then someone else, reinstall, ended and expired sessions). |
| 28 | Download link (new) | Settings → Mobile app accepts any `https://` link (admin only, logged with the admin id). A private GitHub repository's release files need a sign-in, Google Drive shows a virus-scan page for big files, and EAS links expire. | Accepted: CNAS-mobile/README.md says which links work. Check the link on a phone after every change. |
| 29 | jsqr (new) | `jsqr` 1.4.0 (approved 2026-11-26) was last published in 2018. No known advisories; it only reads camera frames in the browser, only where `BarcodeDetector` is missing (iPhone), in a lazy chunk. | Accepted. Replace it if an advisory appears. |
| 30 | Deploys (new) | After an auto-deploy the cached routes and config are the old ones until `php artisan optimize` runs, so a new page 404s, and a new migration isn't applied. | Accepted: checklist section 5 runs them straight after each deploy. |
| 31 | Web root (new) | If the domain pointed at `public_html` the whole repository, `.env` and `CNAS-mobile` would be served. | **Fixed 2026-11-28:** `.htaccess` in the repository root and in `CNAS-web` deny everything (Apache 2.4 and 2.2 syntax); `public/.htaccess` allows the site again and refuses dotfiles except `/.well-known`. This needs Apache or LiteSpeed (nginx ignores `.htaccess`), so the checklist (2.2) checks `/.env` gives 403/404. |
| 32 | Host name (new) | `trustHosts()` refuses any Host that isn't the `APP_URL` host or a subdomain. | Accepted: a wrong `APP_URL` makes every page "Invalid host" (400), which shows at once. Keep `APP_URL=https://tcc-mapsafe.online`. |

**Checked on 2026-11-28 and fine (new features):**
- **Admin and portal API authorization:** every `/api/admin/*` route has `auth:sanctum` and `EnsureUserIsAdmin`, and its form requests check `isAdmin()` again. Alert management needs `EnsureUserCanSendAlerts`; editing an alert, the "Who is safe" view and the help queue are admin only, the help routes use `scopeBindings` (a check must belong to its alert). Portal routes need the student, faculty or staff role; schedule changes go through `ClassSchedulePolicy`. Account changes go through `AccountAdministration` (admins can't be edited or deleted there). Each area has 403 tests (`Api/Admin*ApiTest`, `AlertManagementApiTest`, `HelpRequestTest`, `PlacesApiTest`, `ScheduleApiTest`).
- **Help requests:** answer and ping only during an active emergency (409 otherwise), 10 and 12 a minute; accuracy capped at 5000 m; position deleted with the answer after 30 days; the admin sees it, nobody else.
- **QR codes:** the SVG is generated on the server from `APP_URL` and a place id (no user text in it), printed with `{!! !!}` like the app download QR, which is drawn from the admin's link. No external QR service. The QR scanner only accepts this site's `/navigate?from=`.
- **Toasts:** flash text goes through Blade escaping and `textContent`; never over the alarm takeover.
- **Facing navigation:** compass and GPS stay on the phone; nothing new is sent to the server.
- **Phone push:** Expo receipts delete dead tokens; `EXPO_ACCESS_TOKEN` is only read on the server; phone push for admin reports only goes to tokens linked to admin accounts.
- **Raw Blade output (`{!! !!}`):** only the two QR SVGs and the plain-text part of the concern reply email (text, not HTML).
- **Secrets:** no `.env`, Firebase file or keystore is tracked (`CNAS-mobile/.gitignore`, `.easignore`). `.env.example` has placeholders only.

Still fine from 2026-11-18 (rechecked where touched): admin middleware on every `admin.*` web route; `@csrf` on every form with no exceptions; `Fillable` on every model with `role`, `verified_at`, `email_verified_at`, `alert_trusted_at` and `must_change_password` kept out; photos re-encoded by GD (no EXIF/GPS); COR temp files deleted right after reading; retention jobs scheduled and tested; `AdminSeeder` never resets an admin; `public/sw.js` caches nothing.

## 3. Missing before or soon after launch

- **The instructor's settings** (checklist step 3): web root, the `deploy` branch, queue worker or cron, php.ini limits, outgoing SMTP, the Resend DNS records later, proxy details, symlinks.
- **Run the new migration** on the server (`php artisan migrate --force`, checklist 1.5 and 5): `2026_11_28_153825` adds `device_push_tokens.personal_access_token_id`.
- **Backups:** the database (`mysqldump`, checklist 6.1) and `storage/app/public` (photos are not in git). Ask whether Repohive backs up both.
- **Show the privacy notice to admin-created accounts** at their first sign-in. The page itself is `/privacy` (#8, fixed 2026-12-19).
- **Concern retention** (#10).
- **Branded error pages** (optional, #20).

## 4. Deployment

The deployment steps (first setup, the web root, the message for the instructor, the smoke test, every later update
and rollback) are in **[deploy-checklist.md](deploy-checklist.md)**. The production `.env` is the `#prod` section of
`.env.example`, with every key the app reads and placeholders only.

## 5. What I could not check, and why

- **Repohive itself:** the proxy (if any), whether the web terminal keeps the folder, Node, cron, a 24/7 process,
  symlinks, php.ini and outgoing SMTP. That is why `TRUSTED_PROXIES` is configurable, System status reports the proxy,
  and the queue has a cron fallback. The checklist checks each one on the server.
- **The `.htaccess` files on the real server:** written for Apache 2.4 and 2.2 (LiteSpeed reads both). Not tested on
  Repohive; the checklist's `curl` steps (2.2) are the test.
- **The GitHub Action:** written, not run (it runs on the first push to `main`). Check the Actions tab after the push.
- **Real phones and push on the live site, HTTPS, Gmail delivery:** need the deployed site (checklist section 4).
- **The beta note on screen:** covered by feature tests (web) and the TypeScript check (app); not looked at in a
  browser or on a phone.
- **Migrations on MySQL from scratch:** not run here (the tests use SQLite); the first `migrate --force` on Repohive is
  the check. Back up first on later deploys.
- **Load:** no load test (#11).

## 6. Changed on 2026-11-28

- `database/seeders/DatabaseSeeder.php`: test student only on a local machine; `PRODUCTION_SEEDERS` (#1).
- `app/Models/Alert.php`, `app/Services/CampusMap.php`: caches cleared after commit; alert cache 60 s at most (#2, #14).
- `app/Providers/AppServiceProvider.php`, `Auth\RegisterController::DRAFT_TOKEN` (now public): per-student registration limits (#3).
- `config/trustedproxy.php` (new), `bootstrap/app.php` (`trustHosts()`), `SystemStatus::proxy` (new check) (#5).
- `config/queue.php` (`work_from_scheduler`), `routes/console.php`: queue from the scheduler (#26).
- `.htaccess` (repository root, new), `CNAS-web/.htaccess` (new), `public/.htaccess` (allow + dotfiles) (#31).
- Settings → Directions and the beta note: `DirectionsBetaNote`, `Admin\DirectionsController`, `UpdateDirectionsRequest`, `admin/settings-page`, `pages/navigate-page`, `Api\MapController` (`meta.beta_note`), the app's `campus-map.ts`, `plan-panels.tsx`, `navigate-screen.tsx`.
- `.env.example`: the `#prod` production section.
- `.github/workflows/deploy-branch.yml` (new): builds `public/build` into the `deploy` branch.
- Later the same day: `composer.lock` (#9); `PushTokenController`, `DevicePushToken` (`Prunable`), `config/cnas.php` (`push_tokens`), the `push-tokens` limiter and the daily prune in `routes/console.php` (#24); the `admin-api` limiter and `throttle:admin-api` on the admin groups in `routes/api.php` (#27).
- Last round: `EnsurePasswordIsChanged` (API answer with `code`) on the `auth:sanctum` group in `routes/api.php`, the app's `set-password.tsx`, `ChangePasswordScreen` (`forced`), `_layout.tsx` (#27); migration `2026_11_28_153825`, `DevicePushToken::isHeldByAnotherAccount`, `PushTokenController`, `AuthController::logout` (#33); `SystemStatus::backgroundJobs`, both dashboard controllers, `admin/dashboard-page`, the app's `JobsWarningCard` (#34).
- Docs: `deploy-checklist.md` (new), this file, settings.md, navigation.md, alerts.md, registration.md, the root README, CNAS-mobile/README.md ("Preview build for the live site").

## 7. Accepted risks

Taken on purpose for launch. Each is written down so nobody mistakes it for an oversight; revisit any of them if what
makes it acceptable changes.

| # | Risk | Why it is acceptable |
| --- | --- | --- |
| 6 | The COR is checked by its text only, so a hand-made PDF passes (registration.md). | The registrar has no API to check against, and the QR was decided against; a wrong account is found through "someone used my ID" concerns and deleted, and nothing in CNAS gives a student more than their own portal. |
| 9 | maplibre-gl ≤ 6.4.0 has an XSS in `DOM.sanitize()`. | CNAS never calls it (no MapLibre popups, no `setHTML`), so it can't be triggered; it goes away with the planned maplibre-gl 6 upgrade, a breaking major that needs its own testing. |
| 13 | Sign-in is limited per account + IP, not per IP alone. | Each account still gets 5 tries a minute; a per-IP cap would lock out the whole campus Wi-Fi at once. |
| 15 | Browser push is one job, so a retry re-sends to every browser. | A rare partial failure means some browsers get the alert twice, never zero times; phone push is already batched. |
| 17 | The public COR parser has no decode memory limit. | Uploads are 5 MB at most and rate limited per student and per IP; the worst case is a 500 for that one request. |
| 18 | Registration takes `email`, not `email:rfc,strict`. | It only lets a few odd but deliverable addresses through, and the address must still receive the code. |
| 19 | The footer shows fallback contact details until the admin saves real ones. | The admin fills them in during the smoke test (checklist 4.2), before anyone is told about the site. |
| 20 | Laravel's plain error pages. | They show no details with `APP_DEBUG=false`; only the look is plain. |
| 21 | Street view preloads 4096 px photos. | Only for people who open street view; mobile data cost, not a safety or privacy issue. |
| 22 | Missing indexes on a few columns. | Tables hold hundreds to a few thousand rows; add them when they grow. |
| 23 | Tests run on SQLite only. | Migrations use no SQLite-only SQL; the first `migrate --force` on MySQL is the check, with a backup before later ones. |
| 27 | The admin API throttle runs before the admin check. | A non-admin only uses up a bucket keyed to their own account and is still refused with 403. |
| 28 | The APK link can be any `https://` address. | Only the admin sets it, every change is logged with the admin's id, and CNAS-mobile/README.md says which links work. |
| 29 | `jsqr` hasn't been published since 2018. | No known advisories; it only decodes camera frames in the browser, and only on phones without `BarcodeDetector`. |
| 30 | After an auto-deploy, cached routes are stale until `php artisan optimize`. | The checklist runs it straight after every deploy; the worst case is a 404 on a new page for those minutes. |
| 32 | A wrong `APP_URL` makes every page "Invalid host". | It fails loudly at once, during setup, not silently later. |
| 33 | A phone linked by a session that is still valid (for example after an offline sign-out or a reinstall that kept the same Expo token) can't be linked by another person for up to 30 days. | That phone still gets every campus alert as before; only that person's own help updates go to the earlier account. It clears by itself when that session expires, or at once when the earlier person signs out from that phone or changes their password. |
