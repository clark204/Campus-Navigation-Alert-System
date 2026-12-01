<?php

use App\Http\Controllers\CronController;
use App\Http\Controllers\PanoramaDataController;
use App\Http\Middleware\StartSessionUnlessPolling;
use App\Http\Middleware\ThrottleLivePolls;
use App\Http\Middleware\TrackLastSeen;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\PostTooLargeException;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // cron-job.org's every-minute call (CronController): outside the web group, so no session, cookies or CSRF.
        then: function (): void {
            Route::match(['get', 'post'], 'cron/run', CronController::class)->name('cron.run');
            // The 360° web and HD copies as plain bytes, past the CDN's image shrinking: no session either, so the
            // CDN may cache them.
            Route::get('panorama-data/{file}', PanoramaDataController::class)
                ->where('file', '[A-Za-z0-9_-]+\.jpg')
                ->name('panoramas.data');
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Which proxies may give the visitor's IP address and https: TRUSTED_PROXIES in .env (config/trustedproxy.php).
        // Outside local and tests, only the APP_URL host (and its subdomains) is answered, so a request with a made-up
        // Host header can't make links or emails point at another site.
        $middleware->trustHosts();

        // "Active now" on the admin dashboard: signed-in web and app requests update users.last_seen_at.
        $middleware->web(append: [TrackLastSeen::class]);

        // Live pages poll every 15 s (App\Services\LiveUpdates): a poll never saves the session or sends its cookie,
        // so an open tab doesn't keep a session alive, and polls have their own rate limit.
        $middleware->web(append: [ThrottleLivePolls::class], replace: [StartSession::class => StartSessionUnlessPolling::class]);
        $middleware->api(append: [TrackLastSeen::class]);

        // Signed-in users who open a guest page (landing, login, register, forgot password) go to their role's home,
        // or first to "Choose a new password" / "Verify your email" (User::nextRoute).
        $middleware->redirectUsersTo(fn (Request $request) => route($request->user()->nextRoute()));
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // A 360° photo bigger than php.ini's post_max_size is refused before the session starts, so the upload page
        // can't get a normal form error: send the admin back to it with a flag that shows the size limit.
        $exceptions->render(function (PostTooLargeException $exception, Request $request) {
            if ($request->is('admin/panoramas') && ! $request->expectsJson()) {
                return redirect()->route('admin.panoramas.index', ['too_large' => 1]);
            }
        });
    })->create();
