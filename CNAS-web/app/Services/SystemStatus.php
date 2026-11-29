<?php

namespace App\Services;

use App\Enums\BuildingType;
use App\Http\Requests\Admin\StorePanoramaRequest;
use App\Models\AcademicTerm;
use App\Models\Building;
use App\Models\DevicePushToken;
use App\Models\Path;
use App\Models\Room;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Number;
use Illuminate\Support\Str;
use NotificationChannels\WebPush\PushSubscription;

/**
 * The read-only checks under "System status" on /admin/settings. Each one says OK or Needs attention, with one plain
 * sentence on how to fix it. Never shows a secret (the push keys are only checked for being set).
 */
class SystemStatus
{
    /** The push settings that must be set in .env, by config key. */
    private const PUSH_KEYS = [
        'webpush.vapid.public_key' => 'VAPID_PUBLIC_KEY',
        'webpush.vapid.private_key' => 'VAPID_PRIVATE_KEY',
        'webpush.vapid.subject' => 'VAPID_SUBJECT',
    ];

    /** "Background jobs" turns red for a job that failed this recently… */
    public const FAILED_JOBS_HOURS = 24;

    /** …or one that has been waiting this long (no worker is taking jobs). */
    public const WAITING_JOB_MINUTES = 5;

    /**
     * Keyed so the page can find a check (push-subscribers updates itself while the tab is open).
     *
     * @return array<string, StatusCheck>
     */
    public function checks(Request $request): array
    {
        return [
            'push-keys' => $this->pushKeys(),
            'expo-push' => $this->expoPush(),
            'https' => $this->https($request),
            'proxy' => $this->proxy($request),
            'academic-term' => $this->academicTerm(),
            'map-data' => $this->mapData(),
            'push-subscribers' => $this->pushSubscribers(),
            'jobs' => $this->backgroundJobs(),
            'cron' => $this->webCron(),
            'debug' => $this->debugMode(),
            'app-url' => $this->appUrl($request),
            'storage-link' => $this->storageLink(),
            'writable' => $this->writableFolders(),
            'photos' => $this->photoProcessing(),
        ];
    }

    /** An 8192×4096 360° photo needs about this much memory while its copies are made (PanoramaEncoder with GD). */
    public const PHOTO_MEMORY_BYTES = 512 * 1024 * 1024;

    /** The originals from the 360 camera app are 10–12 MB; uploads must take at least this. */
    public const PHOTO_UPLOAD_BYTES = 15 * 1024 * 1024;

    /** The folders the site writes to: uploads, kept originals, caches, compiled views and logs. */
    public const WRITABLE_FOLDERS = ['storage/app/public', 'storage/app/private', 'storage/framework/cache', 'storage/framework/sessions', 'storage/framework/views', 'storage/logs', 'bootstrap/cache'];

    /**
     * APP_DEBUG on a live site shows visitors the error page with file paths and settings. On a local machine it is
     * expected.
     */
    public function debugMode(): StatusCheck
    {
        $name = 'Error details';

        if (! config('app.debug')) {
            return new StatusCheck($name, true, 'APP_DEBUG is off: visitors get a plain error page.');
        }
        if (app()->isLocal()) {
            return new StatusCheck($name, true, 'APP_DEBUG is on, which is fine on this local machine (APP_ENV=local).');
        }

        return new StatusCheck(
            $name,
            false,
            'APP_DEBUG is on, so visitors who hit an error see file paths and settings.',
            'Set APP_DEBUG=false in .env, then run “php artisan optimize”.',
        );
    }

    /**
     * Links that leave the page (emails, QR codes, push notifications) are built from APP_URL, not from the address the
     * page was opened at, so a wrong APP_URL works in the browser and breaks everywhere else.
     */
    public function appUrl(Request $request): StatusCheck
    {
        $name = 'Site address (APP_URL)';
        $configured = rtrim((string) config('app.url'), '/');
        $actual = $request->getSchemeAndHttpHost();

        if (strcasecmp($configured, $actual) === 0) {
            return new StatusCheck($name, true, 'APP_URL is '.$configured.', the address this page was opened at.');
        }
        if (app()->isLocal()) {
            return new StatusCheck($name, true, 'APP_URL is '.$configured.' and this page was opened at '.$actual.'. Fine while testing locally; emails and QR codes use APP_URL.');
        }

        return new StatusCheck(
            $name,
            false,
            'APP_URL is '.$configured.' but this page was opened at '.$actual.', so emails, QR codes and push links point to the wrong address.',
            'Set APP_URL in .env to '.$actual.' (with https), then run “php artisan optimize”.',
        );
    }

    /** Photos are served from public/storage, a link to storage/app/public made by “php artisan storage:link”. */
    public function storageLink(): StatusCheck
    {
        $name = 'Photo folder link';
        $link = realpath(public_path('storage'));
        $target = realpath(storage_path('app/public'));

        if ($link !== false && $link === $target) {
            return new StatusCheck($name, true, 'public/storage leads to storage/app/public, so uploaded photos can be shown.');
        }

        return new StatusCheck(
            $name,
            false,
            $link === false
                ? 'public/storage is missing, so building photos and 360° photos don’t load.'
                : 'public/storage is a folder of its own, not a link to storage/app/public, so new photos don’t show.',
            'Run “php artisan storage:link” (remove a public/storage folder first). If the host blocks symlink(), ask Repohive to allow it.',
        );
    }

    public function writableFolders(): StatusCheck
    {
        $name = 'Writable folders';
        $blocked = collect(self::WRITABLE_FOLDERS)->reject(fn (string $folder) => is_dir(base_path($folder)) && is_writable(base_path($folder)))->values();

        if ($blocked->isEmpty()) {
            return new StatusCheck($name, true, 'storage and bootstrap/cache can be written to.');
        }

        return new StatusCheck(
            $name,
            false,
            'The site can’t write to '.$blocked->join(', ', ' and ').', so uploads, caches or logs fail there.',
            'On the server run “chmod -R u+rwX,g+rwX storage bootstrap/cache” (docs/deploy-checklist.md 1.7) and create any folder that is missing.',
        );
    }

    /**
     * What makes the copies of a 360° photo (PanoramaEncoder: Imagick when installed, else GD) and whether the server
     * allows enough memory and big enough uploads for the 8192×4096 originals.
     */
    public function photoProcessing(): StatusCheck
    {
        $name = 'Photo processing';
        $imagick = extension_loaded('imagick');
        $gd = function_exists('imagecreatefromjpeg');
        $library = $imagick ? 'Imagick (full colour)' : ($gd ? 'GD (colour at half resolution, which is fine)' : null);
        $memory = $this->photoMemory();
        $upload = StorePanoramaRequest::maxBytes();
        $problems = array_filter([
            $library === null ? 'neither Imagick nor GD with JPEG support is installed, so photos can’t be uploaded' : null,
            $memory === false ? 'PHP can’t get the 512 MB an 8192×4096 photo needs (memory_limit is '.ini_get('memory_limit').' and can’t be raised)' : null,
            $upload < self::PHOTO_UPLOAD_BYTES ? 'uploads stop at '.Number::fileSize($upload, maxPrecision: 0).', smaller than an original 360° photo (10–12 MB)' : null,
        ]);

        if ($problems === []) {
            return new StatusCheck($name, true, $library.'; memory and uploads (up to '.Number::fileSize($upload, maxPrecision: 0).') are enough for 8192×4096 photos.');
        }

        return new StatusCheck(
            $name,
            false,
            ucfirst(implode('; ', $problems)).'.',
            'Ask Repohive for the GD or Imagick extension, memory_limit 512M and upload_max_filesize / post_max_size 40M (or use “php artisan panoramas:import <folder>” over SSH, which has no upload limit).',
        );
    }

    /** Whether PHP has, or may raise itself to, PHOTO_MEMORY_BYTES (PanoramaEncoder raises it per photo). */
    private function photoMemory(): bool
    {
        $limit = (string) ini_get('memory_limit');
        if ($limit === '-1' || ini_parse_quantity($limit) >= self::PHOTO_MEMORY_BYTES) {
            return true;
        }
        if (! function_exists('ini_set')) {
            return false;
        }
        $previous = @ini_set('memory_limit', (string) self::PHOTO_MEMORY_BYTES);
        if ($previous === false) {
            return false;
        }
        ini_set('memory_limit', $previous);

        return true;
    }

    public function pushKeys(): StatusCheck
    {
        $name = 'Push keys';
        $missing = collect(self::PUSH_KEYS)->filter(fn (string $env, string $key) => blank(config($key)))->values();

        if ($missing->isEmpty()) {
            return new StatusCheck($name, true, 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are set.');
        }

        return new StatusCheck(
            $name,
            false,
            'Not set in .env: '.$missing->join(', ', ' and ').'.',
            $missing->contains('VAPID_PUBLIC_KEY') || $missing->contains('VAPID_PRIVATE_KEY')
                ? 'Run “php artisan webpush:vapid” once to add the keys to .env (never regenerate them), then “php artisan config:clear”.'
                : 'Set VAPID_SUBJECT in .env to “mailto:” plus the admin email or to the https site address, then run “php artisan config:clear”.',
        );
    }

    /**
     * Phone push (the TCC NAV app) goes through Expo. EXPO_ACCESS_TOKEN is optional, so this is never red: it only says
     * whether the token will be sent.
     */
    public function expoPush(): StatusCheck
    {
        $name = 'App push (Expo)';

        if (filled(config('services.expo.access_token'))) {
            return new StatusCheck($name, true, 'EXPO_ACCESS_TOKEN is set and is sent with every phone push.');
        }

        return new StatusCheck(
            $name,
            true,
            'EXPO_ACCESS_TOKEN is not set. Phone push still works unless “Enhanced push security” is turned on at expo.dev.',
        );
    }

    public function https(Request $request): StatusCheck
    {
        $name = 'HTTPS';

        if ($request->isSecure()) {
            return new StatusCheck($name, true, 'This page was served over https, so push alerts and phone sensors can work.');
        }

        return new StatusCheck(
            $name,
            false,
            'This page was served over plain http, so browsers block push alerts and phone sensors.',
            'Open the site through its https address (for example the ngrok tunnel) and set APP_URL in .env to it.',
        );
    }

    /**
     * Whether TRUSTED_PROXIES (config/trustedproxy.php) fits how requests reach the server: through a proxy (they carry
     * X-Forwarded-* headers) or straight from visitors. A wrong setting either lets visitors fake their IP address
     * (and get around the sign-in and sign-up limits) or makes every visitor look like the proxy (one shared limit).
     * Shows only the admin's own address. On a local machine it only reports what it sees.
     */
    public function proxy(Request $request): StatusCheck
    {
        $name = 'Visitor IP addresses';
        $peer = (string) $request->server('REMOTE_ADDR');
        $you = (string) $request->ip();
        $proxied = $request->headers->has('X-Forwarded-For') || $request->headers->has('X-Forwarded-Proto');
        $setting = trim(implode(',', (array) config('trustedproxy.proxies')));
        $restart = 'then run “php artisan config:cache”.';

        $problem = match (true) {
            app()->isLocal() => null,
            $proxied && $setting === '' => [
                "Requests come through a proxy at {$peer}, but TRUSTED_PROXIES is empty, so every visitor looks like {$peer} and they all share one sign-in limit.",
                "Set TRUSTED_PROXIES=REMOTE_ADDR in .env, {$restart}",
            ],
            $proxied && in_array($setting, ['*', '**'], true) => [
                "Requests come through a proxy at {$peer}, but TRUSTED_PROXIES=* believes any X-Forwarded-For, so a visitor can fake their IP address.",
                "Set TRUSTED_PROXIES=REMOTE_ADDR (or the proxy's own address) in .env, {$restart}",
            ],
            ! $proxied && $setting !== '' => [
                "Visitors connect straight to the server, but TRUSTED_PROXIES is set ({$setting}), so a visitor can fake their IP address with an X-Forwarded-For header.",
                "Leave TRUSTED_PROXIES empty in .env (TRUSTED_PROXIES=), {$restart}",
            ],
            default => null,
        };

        if ($problem !== null) {
            return new StatusCheck($name, false, $problem[0], $problem[1]);
        }

        return new StatusCheck($name, true, $proxied
            ? "Requests come through a proxy at {$peer}. Your address is seen as {$you}; it should be your real public address."
            : "Visitors connect straight to the server. Your address is seen as {$you}.");
    }

    public function academicTerm(): StatusCheck
    {
        $name = 'Academic term';
        $term = AcademicTerm::current();

        if ($term) {
            return new StatusCheck($name, true, "The current term is {$term->label()}.");
        }

        return new StatusCheck(
            $name,
            false,
            'No current term is set, so registration is closed.',
            'Add or choose the current term on the Academic term page.',
        );
    }

    public function mapData(): StatusCheck
    {
        $counts = [
            'building' => Building::where('type', BuildingType::Building)->count(),
            'path' => Path::count(),
            'room' => Room::count(),
        ];
        $summary = collect($counts)->map(fn (int $count, string $thing) => $count.' '.Str::plural($thing, $count))->join(', ', ' and ');

        if (min($counts) > 0) {
            return new StatusCheck('Map data', true, "The map has {$summary}.");
        }

        return new StatusCheck(
            'Map data',
            false,
            "The map has {$summary}, so directions can't work everywhere.",
            'Import campus.geojson on the Map data page.',
        );
    }

    /**
     * Alert pushes and emails are queued jobs (docs/deploy-checklist.md 1.11). Red when one failed in the last
     * FAILED_JOBS_HOURS, or when the oldest job ready to run has waited more than WAITING_JOB_MINUTES (the worker or the
     * cron fallback isn't running). Counts only: never a job's payload, which can hold names and email codes. Also on
     * the admin dashboard (web and app) while red.
     */
    public function backgroundJobs(): StatusCheck
    {
        $name = 'Background jobs';

        if (config('queue.default') !== 'database') {
            return new StatusCheck($name, true, 'Jobs run as soon as they are sent (QUEUE_CONNECTION is not database), so none can wait.');
        }

        $failed = DB::connection(config('queue.failed.database'))->table(config('queue.failed.table', 'failed_jobs'))
            ->where('failed_at', '>=', now()->subHours(self::FAILED_JOBS_HOURS))
            ->count();
        $oldest = DB::connection(config('queue.connections.database.connection'))->table(config('queue.connections.database.table', 'jobs'))
            ->whereNull('reserved_at')
            ->where('available_at', '<=', now()->getTimestamp())
            ->min('available_at');
        $waitedMinutes = $oldest === null ? 0 : intdiv(now()->getTimestamp() - (int) $oldest, 60);

        $problems = [];
        $fixes = [];
        if ($failed > 0) {
            $problems[] = $failed.' '.Str::plural('job', $failed).' failed in the last '.self::FAILED_JOBS_HOURS.' hours, so some alert pushes or emails may not have gone out.';
            $fixes[] = 'See them with “php artisan queue:failed”. Once the cause is fixed, clear them with “php artisan queue:flush” (don’t retry old alert pushes: they would alert everyone again).';
        }
        if ($waitedMinutes > self::WAITING_JOB_MINUTES) {
            $problems[] = "The oldest waiting job has waited {$waitedMinutes} minutes, so the queue worker isn’t running.";
            $fixes[] = 'Start the queue worker, or check the cron fallback (QUEUE_WORK_FROM_SCHEDULER, docs/deploy-checklist.md 1.11).';
        }

        if ($problems === []) {
            return new StatusCheck($name, true, 'No job failed in the last '.self::FAILED_JOBS_HOURS.' hours, and none has waited more than '.self::WAITING_JOB_MINUTES.' minutes.');
        }

        return new StatusCheck($name, false, implode(' ', $problems), implode(' ', $fixes));
    }

    /**
     * When cron-job.org last called /cron/run (WebCron, docs/deploy-checklist.md 1.12). Off is fine (a real cron and
     * worker do the work), so an empty CRON_TOKEN isn't red; "Background jobs" turns red anyway if nothing works the
     * queue.
     */
    public function webCron(): StatusCheck
    {
        $name = 'Cron URL (/cron/run)';
        $cron = app(WebCron::class);
        $fix = 'Check the job at cron-job.org: URL '.route('cron.run').', every minute, header X-Cron-Token with the CRON_TOKEN value (docs/deploy-checklist.md 1.12). Its history shows the error.';

        if ($cron->tokenIsTooShort()) {
            return new StatusCheck(
                $name,
                false,
                'CRON_TOKEN is shorter than '.WebCron::MIN_TOKEN_LENGTH.' characters, so /cron/run is off.',
                'Set CRON_TOKEN in .env to the output of “openssl rand -hex 32”, run “php artisan config:cache”, and put the same value in the cron-job.org header.',
            );
        }

        if (! $cron->enabled()) {
            return new StatusCheck($name, true, 'Off: CRON_TOKEN is empty. Not needed with a real cron and queue worker; without them (Repohive), see docs/deploy-checklist.md 1.12.');
        }

        $lastRun = $cron->lastRunAt();
        if ($lastRun === null) {
            return new StatusCheck($name, false, 'CRON_TOKEN is set, but /cron/run hasn’t been called yet, so the schedule and the queue aren’t running.', $fix);
        }

        if ($lastRun->gt(now()->subMinutes(WebCron::FRESH_MINUTES))) {
            return new StatusCheck($name, true, 'Last ran '.$lastRun->diffForHumans().'.');
        }

        return new StatusCheck($name, false, 'Last ran '.$lastRun->diffForHumans().', so the schedule and the queue may have stopped.', $fix);
    }

    public function pushSubscribers(): StatusCheck
    {
        $name = 'Push subscribers';
        $browsers = PushSubscription::count();
        $phones = DevicePushToken::count();
        $devices = $browsers + $phones;

        if ($devices > 0) {
            return new StatusCheck($name, true, $devices.' '.Str::plural('device', $devices).' '.($devices === 1 ? 'has' : 'have')
                .' emergency alerts turned on ('.$browsers.' '.Str::plural('browser', $browsers).', '.$phones.' '.Str::plural('phone', $phones).' with the app).');
        }

        return new StatusCheck(
            $name,
            false,
            'No device has emergency alerts turned on yet.',
            'Ask students to tap “Turn on emergency alerts” on their portal home or the landing page, or to install the TCC NAV app.',
        );
    }
}
