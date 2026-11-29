<?php

namespace App\Console\Commands;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

/**
 * "Like production" on this computer (composer run prod-check, docs/deploy-checklist.md): the built assets (no Vite
 * dev server), cached config, routes, views and events, APP_ENV=production and APP_DEBUG=false, served at APP_URL's
 * host so the trusted-host check behaves as it does live.
 *
 * It never sets APP_ENV=production in the environment: Laravel would then load .env.production (the live database,
 * mail and push keys). It caches the config from .env.prod-check instead, a copy of the local .env with only those
 * two values changed, and deletes that copy straight after.
 */
#[Signature('prod-check {--port=8001 : Port to serve on (8000 is the dev server\'s)}')]
#[Description('Serve this site like the live server: built assets, cached config/routes/views, APP_ENV=production, APP_DEBUG=false. Run php artisan optimize:clear afterwards.')]
class ProdCheck extends Command
{
    public const ENV_NAME = 'prod-check';

    public function handle(): int
    {
        $port = (int) $this->option('port');
        $appUrl = (string) config('app.url');
        $host = parse_url($appUrl, PHP_URL_HOST) ?: 'localhost';
        $devPort = (int) (parse_url($appUrl, PHP_URL_PORT) ?: 8000);

        if (File::exists(base_path('.env').'.'.self::ENV_NAME)) {
            $this->error('.env.'.self::ENV_NAME.' already exists: remove it first (an earlier check stopped half way).');

            return self::FAILURE;
        }
        // A dev server would serve the production cache too (it reads bootstrap/cache on every request).
        if ($this->listening($devPort)) {
            $this->error("Something is serving on port {$devPort} (composer run dev?). Stop it first: it would pick up the production cache too.");

            return self::FAILURE;
        }
        if (! File::exists(public_path('build/manifest.json'))) {
            $this->error('There is no build in public/build. Run npm run build first (composer run prod-check does).');

            return self::FAILURE;
        }
        File::delete(public_path('hot'));

        $envFile = base_path('.env').'.'.self::ENV_NAME;
        File::put($envFile, self::productionEnv((string) File::get(base_path('.env'))));
        try {
            $optimize = Process::path(base_path())->env(['APP_ENV' => false, 'APP_DEBUG' => false])
                ->run([PHP_BINARY, 'artisan', 'optimize', '--env='.self::ENV_NAME]);
        } finally {
            File::delete($envFile);
        }
        $this->output->write($optimize->output().$optimize->errorOutput());
        if ($optimize->failed()) {
            $this->error('php artisan optimize failed, so the live server would fail too. Fix the error above.');

            return self::FAILURE;
        }

        $this->newLine();
        $this->info('Like production: built assets, cached config/routes/views, APP_ENV=production, APP_DEBUG=false (database and keys from .env).');
        $this->line("Open http://{$host}:{$port}. Any other host name answers 400 Bad Request, as the live site does when APP_URL is wrong.");
        $this->warn('When you are done: Ctrl+C, then php artisan optimize:clear (back to normal dev). Until then every server here uses the production cache.');
        $this->newLine();

        passthru(escapeshellarg(PHP_BINARY).' artisan serve --host='.escapeshellarg($host).' --port='.$port, $status);

        return $status === 0 ? self::SUCCESS : self::FAILURE;
    }

    /** The local .env with APP_ENV=production and APP_DEBUG=false; every other value stays as it is. */
    public static function productionEnv(string $env): string
    {
        $lines = preg_split('/\R/', $env) ?: [];
        $kept = array_filter($lines, fn (string $line) => ! preg_match('/^\s*(APP_ENV|APP_DEBUG)\s*=/', $line));

        return implode(PHP_EOL, [...$kept, 'APP_ENV=production', 'APP_DEBUG=false']).PHP_EOL;
    }

    private function listening(int $port): bool
    {
        $socket = @fsockopen('127.0.0.1', $port, $code, $message, 0.5);
        if ($socket === false) {
            return false;
        }
        fclose($socket);

        return true;
    }
}
