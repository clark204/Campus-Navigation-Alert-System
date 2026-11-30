# Deploy checklist: Repohive Cloud (tcc-mapsafe.online)

Read this before deploying or updating the live site. Why each step is there is in `deploy-review.md`.

**The setup:** Repohive shared hosting, PHP 8.3, MySQL, a web terminal, and auto-deploy from GitHub into `public_html`.
So `public_html` holds the whole repository, and the Laravel app is `public_html/CNAS-web`. The domain must point at
**`public_html/CNAS-web/public`**, never at `public_html` or `public_html/CNAS-web`.

**Web terminal rules** (it has quirks):
- Run `cd` alone on its own line. Never `cd folder && command`.
- `~` does not mean your home folder. Use the full path that `pwd` prints, or a path relative to where you are.
- If a command says "Could not open input file: artisan", the terminal has lost the folder. Run `cd` again, or call
  the app by its full path: `php /full/path/public_html/CNAS-web/artisan …` and
  `composer --working-dir=/full/path/public_html/CNAS-web …`.
- Below, `APP` stands for the full path of `public_html/CNAS-web` (for example `/home/clark/public_html/CNAS-web`).

---

## 1. First-time server setup

### 1.1 Find your folder and check PHP

```
pwd
```
```
ls
```
You should see `public_html`. Then:
```
cd public_html/CNAS-web
```
```
pwd
```
Write down what `pwd` prints: that is `APP`.
```
php -v
```
```
php -m
```
Needed: PHP 8.3 and these modules: `gd`, `exif`, `openssl`, `pdo_mysql`, `mbstring`, `intl`, `bcmath`, `fileinfo`,
`curl`, `zip`. (`gmp` is optional; it makes push faster.)
```
composer -V
```
```
node -v
```
`node -v` only decides how the front end is built (1.9). "command not found" is fine.

### 1.2 PHP packages

```
composer install --no-dev --optimize-autoloader --no-interaction
```

### 1.3 The .env file

Make `.env` from the production section of `.env.example` (every line there starts with `#prod `):
```
grep '^#prod' .env.example | sed -E 's/^#prod ?//' > .env
```
```
chmod 600 .env
```
Open `CNAS-web/.env` in Repohive's file manager and replace every `CHANGE_ME`:
- `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`: the MySQL database Repohive gave you (a user for this database only).
- `MAIL_USERNAME`, `MAIL_FROM_ADDRESS`: the Gmail address that sends the codes. `MAIL_PASSWORD`: a Google
  **App password** for it (Google account → Security → 2-Step Verification → App passwords), not the Gmail password.
- `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`: the first admin account (strong password).
- `VAPID_SUBJECT`: `mailto:` plus the admin email.
- Leave `APP_KEY`, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` empty: the next commands fill them.
- Leave `TRUSTED_PROXIES=REMOTE_ADDR` for now; step 2.3 tells you if it must change.
- `QUEUE_WORK_FROM_SCHEDULER`: `false` if Repohive runs a 24/7 queue worker for you, `true` if they only give cron
  (step 3).
- `CRON_TOKEN`: only with no crontab at all (step 1.12). Fill it with the output of `openssl rand -hex 32`.
- `CLIENT_AI_API_KEY`: the Repohive Cloud AI Gateway key for "Ask TCC NAV" (docs/assistant.md). Server only; the
  browser and the app never see it. Keep `ASSISTANT_ENABLED=false` until the key is in, then set it to `true` and run
  `php artisan config:cache`. Settings → Ask TCC NAV then shows "On" and the use and cost per day.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: the "Web application" OAuth client in Google Cloud ("Sign in with
  Google", docs/registration.md has the Google Cloud steps). Keep `GOOGLE_REDIRECT_URI` as it is; it must be listed on
  that client. `GOOGLE_ANDROID_CLIENT_IDS` can stay empty. Empty client ID or secret = no Google button.

Never paste these values into a chat, an issue or a commit.

### 1.4 Keys (once, ever)

```
php artisan key:generate --force
```
```
php artisan webpush:vapid --force
```
Both write into `.env`. Never run them again on this server: a new `APP_KEY` signs everyone out, and new VAPID keys
stop every browser's alerts until each person turns them on again.

### 1.5 Database

```
php artisan migrate --force
```
Then the named seeders, one at a time, in this order. **Never plain `php artisan db:seed`** (on a local machine it
also creates a test student with a known password; on the server it now skips it, but the named list is the rule):
```
php artisan db:seed --class=CollegeSeeder --force
```
```
php artisan db:seed --class=ProgramSeeder --force
```
```
php artisan db:seed --class=AcademicTermSeeder --force
```
```
php artisan db:seed --class=AdminSeeder --force
```
```
php artisan db:seed --class=CampusMapSeeder --force
```
```
php artisan db:seed --class=EmergencyContactSeeder --force
```

What each one adds (none adds demo or test data, and each is safe to run again):

| Seeder | Adds | Needed |
| --- | --- | --- |
| `CollegeSeeder` | The 9 TCC colleges (C01 and C02 confirmed; C03–C09 names to check against the handbook) | Yes |
| `ProgramSeeder` | The program codes as printed on the COR (only BSIT confirmed from a real COR). A COR whose program is missing is refused, so add any missing program before students register | Yes |
| `AcademicTermSeeder` | 2026-2027 1st Semester as the current term, only if no term is current. Check Settings → Academic term after the first sign-in | Yes |
| `AdminSeeder` | The admin account from `ADMIN_*`. Never resets an existing admin | Yes |
| `CampusMapSeeder` | Buildings, paths, stairs and rooms from `database/data/maps` (the real campus map) | Yes |
| `EmergencyContactSeeder` | Campus security, School clinic, Guidance office: hidden and without numbers until the admin adds them | Optional (harmless) |

### 1.6 Uploaded photos

```
php artisan storage:link
```
If it fails ("symlink() has been disabled"), ask Repohive to allow it: building photos and 360° photos are served
from `public/storage`. The photos themselves are not in git: to keep the ones from your PC, upload your local
`CNAS-web/storage/app/public/place-photos` and `…/panoramas` folders into the same place on the server (file manager).

Sharper 360° photos (8192 HD copies, see docs/navigation.md "Sharp copies"): after `migrate`, run
```
php artisan panoramas:rebuild-copies
php artisan optimize
php artisan cache:forget campus_map.payload
```
The rebuild prints which encoder ran (GD: 4:2:0 colour; Imagick: 4:4:4) and needs about 450 MB of memory per 8192
photo. Photos added before originals were kept get only the new encoding: give them full detail with
`php artisan panoramas:import <folder of p1.jpg, p2.jpg…> --replace` or "Replace photos" in admin.

### 1.7 Folder permissions

```
chmod -R u+rwX,g+rwX storage bootstrap/cache
```
```
ls -ld storage storage/logs bootstrap/cache
```
They must be writable by the user PHP runs as (on shared hosting, usually your own user).

### 1.8 Remove the admin password from .env

After you sign in once (section 4) and change the password in Settings → My account, delete the `ADMIN_PASSWORD=`
value in `.env`. The seeder never needs it again.

### 1.9 Front-end assets (`public/build`)

`public/build` is gitignored, and Repohive deploys from git, so the built CSS and JS must come from somewhere.

| Option | How | Good | Bad |
| --- | --- | --- | --- |
| **A. `deploy` branch built by GitHub (recommended)** | `.github/workflows/deploy-branch.yml` runs on every push to `main`: JS tests, `npm run build`, then pushes `main` + `public/build` to the `deploy` branch. Repohive auto-deploys `deploy` instead of `main`. | No Node on the server. The build always matches the code. Nothing to remember. A failed build never reaches the site. | Needs Repohive to deploy a branch other than `main` (one setting). About 2 minutes between a push and the deploy. `deploy` has build commits you don't push yourself. |
| B. Build on the server | After each deploy: `npm ci` then `npm run build` in `APP`. | Simple, no CI. | Needs Node 22+ on the server, about 300 MB of `node_modules` and a lot of memory, which shared hosting often refuses. The site is unstyled between the pull and the build. |
| C. Commit `public/build` to `main` | Remove `/public/build` from `.gitignore`; run `npm run build` before every push. | Works with any host. | Easy to forget: an old build with new Blade breaks pages. Big diffs on every change. |

**Recommendation: A.** Ask Repohive (step 3) to point auto-deploy at the `deploy` branch. If they can't, use C.
- With A: the first push to `main` after this change creates `deploy`. In GitHub → Actions, check "Build deploy
  branch" is green. On the server `ls public/build/manifest.json` must show the file.
- If `deploy` is ever wrong, run the workflow again by hand: GitHub → Actions → Build deploy branch → Run workflow.

### 1.10 Cache everything

```
php artisan optimize
```
(`config:cache`, `route:cache`, `view:cache` and `event:cache` in one.) Run it again after every `.env` change.

### 1.11 Queue worker and scheduler

What Repohive gives you decides this (ask with the message in step 3):
- **Preferred: a 24/7 worker** (Supervisor or their process manager) running, from `APP`:
  `php artisan queue:work --tries=3 --timeout=120 --sleep=3 --max-time=3600`, restarted automatically when it stops.
  Keep `QUEUE_WORK_FROM_SCHEDULER=false`.
- **And always: cron every minute** for the scheduler:
  `* * * * * php APP/artisan schedule:run >> /dev/null 2>&1`
  (with the real path for `APP`). It deletes drafts, old sign-ins and "I'm safe" answers on time (RA 10173) and
  checks phone push receipts.
- **Cron only, no worker allowed:** set `QUEUE_WORK_FROM_SCHEDULER=true` in `.env`, then `php artisan optimize`. The
  same cron line then also works the queue for up to 55 seconds every minute (`queue:work --stop-when-empty
  --max-time=55`), so alerts and emails go out within about a minute instead of seconds.

Check it works:
```
php artisan schedule:list
```
After a test alert (section 4), the `jobs` table should empty within a minute and `failed_jobs` stay empty:
```
php artisan queue:failed
```
- **No crontab and no worker at all (Repohive today):** use step 1.12 instead of the cron line.

### 1.12 No crontab: cron-job.org calls /cron/run

Repohive has no crontab and no 24/7 worker, so a free outside service calls a secret URL every minute. Each call
runs the due scheduled tasks and works the queue for up to 20 seconds, inside the web request (`exec` and
`proc_open` are off there, so nothing starts a child process). Code: `App\Services\WebCron`, `CronController`.

1. In `.env`, set a long random `CRON_TOKEN` (at least 32 characters). Make one in the web terminal:
   ```
   openssl rand -hex 32
   ```
   (no openssl: `php artisan tinker --execute 'echo bin2hex(random_bytes(32));'`). Paste it after `CRON_TOKEN=`,
   then `php artisan optimize`. Keep it secret: anyone with it can make the site run its jobs (nothing more).
2. Go to https://cron-job.org, **create a free account** and confirm the email.
3. **Create cronjob:**
   - Title: `CNAS`
   - URL: `https://tcc-mapsafe.online/cron/run`
   - Schedule: **every 1 minute**
   - Advanced → Request method: **POST**
   - Advanced → Headers → add: key `X-Cron-Token`, value the `CRON_TOKEN` from `.env`
   - Advanced → Timeout: **30 seconds**
   - Notifications: turn on "the job fails" (email when it stops working)
   - Save.
4. Check it: the job's **History** shows status **204** (nothing to do) or **200** with
   `{"tasks":…,"jobs":…,"failed":…}`. Then on the site, Settings → **System status → Cron URL (/cron/run)** should say
   "Last ran … seconds ago" in green (red once the last call is 3 minutes old or more). After a test alert,
   "Background jobs" stays OK.

What the URL answers:
- **404** (the site's normal "not found"): the header is missing or wrong, or `CRON_TOKEN` is empty or too short.
  Copy the token again, with no spaces, and run `php artisan optimize` after changing `.env`.
- **429**: more than 4 calls a minute from one address. Only one cron-job.org job should call it.
- **204**: OK, nothing was due. **200**: OK, it worked (counts only, never what a job holds).
- A call that comes while the previous one is still running answers 204 and does nothing (a cache lock).

Prefer the header: a `?token=…` in the URL also works (for services that can only do GET), but URLs end up in
server logs. Keep `QUEUE_WORK_FROM_SCHEDULER` as it is: the URL works the queue either way. If Repohive later adds a
real cron and worker, empty `CRON_TOKEN` and delete the cron-job.org job.

---

## 2. Pointing tcc-mapsafe.online at CNAS-web/public

### 2.1 Set the document root

In Repohive's domain settings, set the document root (web root) of `tcc-mapsafe.online` to
`APP/public` (that is `public_html/CNAS-web/public`). Turn on HTTPS (a free certificate) and "Force HTTPS" if offered.

The repo has a safety net in case this is ever wrong: `public_html/.htaccess` and `public_html/CNAS-web/.htaccess`
deny every request, and only `CNAS-web/public/.htaccess` allows the site again. Pointing the domain at the wrong
folder gives 403 Forbidden, never the source code, `.env`, `vendor` or `CNAS-mobile`.

### 2.2 Check it worked

From the web terminal or any computer:
```
curl -sI https://tcc-mapsafe.online/ | head -1
```
→ `HTTP/2 200` (or `HTTP/1.1 200 OK`).
```
curl -sI https://tcc-mapsafe.online/up | head -1
```
→ 200.
```
curl -sI https://tcc-mapsafe.online/.env | head -1
```
→ **403 or 404. Anything else (200, or a file download) means stop and fix the document root now.**
```
curl -sI https://tcc-mapsafe.online/CNAS-web/.env | head -1
```
→ 404 (or 403).
```
curl -sI https://tcc-mapsafe.online/composer.json | head -1
```
→ 404.
```
curl -sI http://tcc-mapsafe.online/ | head -3
```
→ a 301 redirect to `https://`. If it answers 200 over http, ask Repohive to force HTTPS.

In a browser: the landing page is styled (the CSS from `public/build` loads), and the browser console shows no "mixed
content" warnings.

### 2.3 Check the proxy setting

Sign in as admin and open **Settings → System status**:
- **HTTPS**: OK.
- **Visitor IP addresses**: OK, and "Your address is seen as …" matches your real public address (search "what is
  my IP" on the same device). If it says Needs attention, it names the `TRUSTED_PROXIES` value to put in `.env`
  (`REMOTE_ADDR` or empty). Change it, run `php artisan optimize`, reload the page.
  If it says OK but shows an address that isn't yours (for example a Cloudflare one), there are two proxies: ask
  Repohive for their proxy IP ranges and put them in `TRUSTED_PROXIES`, comma-separated.
- **Push keys**: OK. **Map data**: OK. **Academic term**: OK.

### 2.4 The CDN shrinks images: 360° photos go around it

The site sits behind the host's CDN (`Server: hcdn`). Its image optimisation shrinks every large image to 1600×800
(WebP for browsers), and the Repohive panel has no switch for it (found 2026-11-30). So:
- the 360° web (4096) and HD (8192) copies are served by `GET /panorama-data/{file}` as `application/octet-stream`,
  which the optimiser leaves alone (`PanoramaDataController`; the viewer turns the bytes back into a JPEG);
- `public/.htaccess` also sends `Cache-Control: … no-transform` on `/storage/panoramas/*` (phone copies, thumbnails).

After deploying this, run `php artisan cache:forget campus_map.payload` so /api/map hands out the new links. Check:
```
curl -sI https://tcc-mapsafe.online/panorama-data/<a photo>-hd.jpg
```
`content-type: application/octet-stream` and a `content-length` of several MB (the file's size on the server), not
`image/webp` or ~300 KB. Then open `/navigate?photo=pn1&debug=1`: the badge must end on `texture 8192×4096` with no
SMALLER line. For the plain storage files, `curl -sI https://tcc-mapsafe.online/storage/panoramas/<a photo>-hd.jpg`
shows whether the CDN honours `no-transform` (if it still says `image/webp` or ~300 KB, it does not).

---

## 3. Message for the instructor

Copy, fill in the brackets, send:

> Hello Sir, CNAS is ready to deploy on Repohive (tcc-mapsafe.online). Could you help with these settings?
> 1. **Web root:** point tcc-mapsafe.online to `public_html/CNAS-web/public`, with HTTPS forced.
> 2. **Auto-deploy branch:** can it deploy the `deploy` branch instead of `main`? (GitHub builds the CSS/JS there, so
>    the server needs no Node.)
> 3. **Queue worker:** can a process run 24/7: `php artisan queue:work --tries=3 --timeout=120` in
>    `public_html/CNAS-web`, restarted if it stops? It sends the emergency push alerts and emails. If not, cron
>    every minute is enough (next item).
> 4. **Cron every minute:** `* * * * * php [full path]/public_html/CNAS-web/artisan schedule:run`
> 5. **Upload limits (php.ini):** `upload_max_filesize = 40M`, `post_max_size = 50M`, `memory_limit = 512M`,
>    `max_execution_time = 120`. Students upload their COR (PDF, up to 5 MB) and the admin uploads photos (up to
>    8 MB each, 360° photos up to 40 MB).
> 6. **Email:** may the server connect out to smtp.gmail.com on port 587 (and later smtp.resend.com on 465)? Later
>    we will send from no-reply@tcc-mapsafe.online with Resend: could you add the 4 DNS records Resend gives us
>    (an MX and a TXT/SPF record on `send.tcc-mapsafe.online`, the DKIM TXT record `resend._domainkey`, and a DMARC
>    TXT record `_dmarc`)? I'll send the exact values from the Resend dashboard.
> 7. **Proxy/HTTPS:** is there a proxy or load balancer (or Cloudflare) in front of the site? If so, which IP
>    addresses does it use, and does it send X-Forwarded-For and X-Forwarded-Proto?
> 8. **Symlinks:** is `php artisan storage:link` allowed (for uploaded photos)?
>
> Thank you, Sir!

---

## 4. Smoke test after the first deploy

Use a phone on mobile data (not the campus Wi-Fi) and a computer. Tick each one.

1. **Landing page:** https://tcc-mapsafe.online opens, styled, with the campus map. No console errors.
2. **Admin sign-in:** sign in with `ADMIN_USERNAME`. Change the password (Settings → My account). Fill in
   Contact details and Emergency contacts (the footer shows placeholder details until then). Check Settings →
   Academic term and Settings → System status (all OK, see 2.3).
3. **Register with a COR:** on the phone, Register → upload a real current-term COR → confirm → email and password.
4. **Email code arrives:** within a minute (seconds with a worker). Check spam. Enter it: the portal opens.
   Nothing after 2 minutes: `php artisan queue:failed`, then `storage/logs/laravel-*.log`.
5. **Sign in again** on another device with the school ID.
5b. **Google:** Settings → My account → Google account → Link Google, pick your Google account: "Linked". Sign out,
   then "Continue with Google" on the sign-in page opens the portal. A Google account with no TCC NAV account shows
   "No TCC NAV account uses this Google account…". In the app (APK 1.0.6 or later): Continue with Google too.
6. **/navigate over HTTPS on the phone:** pick a start and a destination, Start. The location prompt appears, the
   dot moves, and the "Beta: directions may be off…" note shows above the pickers.
7. **Alerts on:** on the phone's browser, turn on emergency alerts. Install the TCC NAV app (preview APK, see
   CNAS-mobile/README.md) and allow notifications. System status → Push subscribers counts both.
8. **Send a DRILL:** Admin → Alerts → Send, tick **Drill**, level Emergency. Within a minute: the web push on the
   phone browser, the phone push from the app (drill sound), and the takeover on open pages saying DRILL.
9. **I'm safe:** tap "I'm safe" on the phone. The admin's live count goes up within 10 seconds.
10. **All clear:** end the drill with All clear. Both pushes turn into "ALL CLEAR", the banner turns green.
11. **QR code:** Admin → Rooms → QR code on a room → Download PNG, open it on a screen, scan it with the phone's
    camera: it opens `https://tcc-mapsafe.online/navigate?from=…` with that room as the start.
12. **Background jobs:** Settings → System status → Background jobs is OK (no failed job, none waiting over 5 minutes),
    and, with cron-job.org (1.12), Cron URL says it ran under 3 minutes ago.
13. **Logs:** `ls storage/logs` and look at today's file: no errors.

Then put the APK link in Settings → Mobile app (CNAS-mobile/README.md, "Preview build for the live site").

---

## 5. Every later update

Each push to `main` (with option A: each green "Build deploy branch" run) auto-deploys new code into `public_html`.
The new code runs right away, but the database and the caches don't update by themselves. In the web terminal:

```
cd public_html/CNAS-web
```
Only when `composer.lock` changed (new or updated PHP packages):
```
composer install --no-dev --optimize-autoloader --no-interaction
```
Back up the database first when the update has a new migration (see 6.1), then:
```
php artisan migrate --force
```
```
php artisan optimize
```
(that is `config:cache`, `route:cache`, `view:cache`, `event:cache`). Do it straight after the deploy: until then
the cached routes are the old ones, so a new page gives 404.
```
php artisan queue:restart
```
(the worker finishes its job and restarts on the new code; harmless with the cron-only setup).

Assets: option A brings the new `public/build` with the deploy, nothing to run. Option B: `npm ci`, then
`npm run build`. Option C: you built before pushing.

Check: open the site and Settings → System status ("Background jobs" turns red, and the dashboard warns, when a job
failed in the last 24 hours or the queue stopped). Never `php artisan queue:retry` an old alert push: it would alert
everyone again; clear failed jobs with `php artisan queue:flush` once the cause is fixed.

## 5a. See what the live site will show, before you push

`composer run dev` hides several differences from the server: Vite serves the CSS (and scans differently), nothing is
cached, APP_ENV is local and errors show their details. To see the site the way tcc-mapsafe.online will:

1. Stop `composer run dev` (Ctrl+C). The check refuses to start while port 8000 is in use: a running dev server would
   read the production cache too.
2. Run:
   ```
   composer run prod-check
   ```
   It runs `npm run build` (the same build the GitHub Action makes), removes `public/hot` (no Vite dev server),
   runs `php artisan optimize` (config, routes, views, events cached, as on the server) with APP_ENV=production and
   APP_DEBUG=false, and serves on http://localhost:8001 (APP_URL's host).
   It uses your local `.env` (local database, local keys) with only those two values changed. It never sets
   APP_ENV=production in the environment: Laravel would then load `.env.production`, the live database and keys.
3. Click through the pages you changed. An error now looks the way visitors see it (no stack trace).
4. Back to normal dev, every time:
   ```
   php artisan optimize:clear
   ```
   Until you do, every local server uses the production cache (debug off, old routes and config). If MySQL is off,
   `optimize:clear` stops at the cache step; run `php artisan config:clear`, `route:clear`, `event:clear` and
   `view:clear` instead.

### What can work locally and fail live

| Difference | What goes wrong live | Guarded by |
| --- | --- | --- |
| CSS built by the GitHub Action, which has no `vendor/` and no compiled views | Classes that Tailwind found only there are missing (the broken pagination on 360° photos) | `app.css` has no `@source` into vendor/ or storage/; Laravel's pagination views are overridden in `resources/views/vendor/pagination`; `CssSourcesTest`; the Action fails if such an `@source` comes back. `npm run build` here now makes byte-identical CSS to the Action's |
| APP_ENV is not local, so `trustHosts()` is on | Every page answers 400 Bad Request when APP_URL's host isn't the site's (e.g. APP_URL left at localhost) | Set APP_URL=https://tcc-mapsafe.online; prod-check shows the same 400 on any host but APP_URL's |
| Config is cached (`php artisan optimize`) | A changed .env does nothing until `php artisan optimize` runs again; `env()` outside config/ is null | No `env()` outside config/ (checked); run optimize after every .env change |
| Routes and views are cached | A new page is 404 until `php artisan optimize` | Section 5 runs it after every deploy; all routes cache without errors |
| APP_DEBUG | Visitors see file paths and settings on an error | System status "Error details" |
| APP_URL (http vs https, wrong host) | QR codes, emails and push icons point to the wrong address | System status "Site address (APP_URL)" |
| Imagick vs GD, memory_limit, upload size | Photo uploads fail or are rejected; an 8192 photo needs about 512 MB | `PanoramaEncoder` falls back to GD when Imagick refuses a photo and works when the host disables `ini_set()`; System status "Photo processing" |
| Queue | Locally `composer run dev` runs a worker; live, mail and push wait for /cron/run | System status "Background jobs" and "Cron URL" (1.12) |
| `public/storage` link | Photos 404 | System status "Photo folder link" (1.6) |
| Folder permissions | Uploads, caches and logs fail | System status "Writable folders" (1.7) |
| Case of file names (Windows ignores it, Linux doesn't) | A view or class referenced with the wrong case is "not found" | Checked on 2026-11-29: no mismatch in views, classes, public assets or git's file names |
| `.env.production` on this PC | Anything run with APP_ENV=production in the environment uses the live database and keys | prod-check never does; keep it that way |

---

## 6. Rollback

### 6.1 Before a risky update: back up the database

```
mysqldump --no-tablespaces -u DB_USERNAME -p DB_DATABASE > ../../cnas-backup-2026-11-28.sql
```
(It asks for `DB_PASSWORD`. `../../` puts the file next to `public_html`, where the web can't reach it. Use
today's date.) Download it with the file manager and delete it from the server when you no longer need it: it holds
students' details.

### 6.2 Go back to the previous version

**Best: revert on GitHub** (keeps history, rebuilds the assets, Repohive deploys it like any update):
1. On your PC: `git log --oneline -5`, find the bad commit, `git revert <commit>`, `git push`.
2. If the bad update had a migration, first undo it on the server, **while the bad code is still deployed** (its
   `down()` is in that code): `php artisan migrate:rollback --step=1 --force` (one step per migration it added;
   `php artisan migrate:status` shows them).
3. After the revert is deployed: section 5 (`optimize`, `queue:restart`).

**Fast, on the server** (when the site is down and you need it back now):
```
git -C .. log --oneline -5
```
(`..` is `public_html`, the repository. If it says "not a git repository", Repohive keeps git elsewhere: use their
dashboard's redeploy of an earlier commit instead, then the commands after `reset` below.) Pick the commit before the
bad one, then:
```
git -C .. reset --hard <previous commit>
```
```
composer install --no-dev --optimize-autoloader --no-interaction
```
```
php artisan optimize
```
```
php artisan queue:restart
```
Then revert the bad commit on GitHub as above, or the next auto-deploy brings it back. With option A, pick a commit
on the `deploy` branch (it has the matching build).

**Never** run `migrate:fresh`, `migrate:reset` or `db:wipe` on the server: they delete every account. If data was
damaged, restore the backup from 6.1 with `mysql -u DB_USERNAME -p DB_DATABASE < backup.sql`.
