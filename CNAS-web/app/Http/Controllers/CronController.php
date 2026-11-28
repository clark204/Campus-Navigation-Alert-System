<?php

namespace App\Http\Controllers;

use App\Services\WebCron;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\RateLimiter;

/**
 * GET or POST /cron/run, called every minute by cron-job.org (WebCron). Outside the web middleware: no session, no
 * cookies, no CSRF. A missing or wrong token gets the same 404 as any unknown page, so the URL can't be found.
 */
class CronController extends Controller
{
    /** Calls one IP address may make a minute (cron-job.org makes one). */
    public const PER_MINUTE = 4;

    public function __invoke(Request $request, WebCron $cron): Response|JsonResponse
    {
        abort_unless($cron->accepts($request->header('X-Cron-Token') ?? $request->query('token')), 404);

        // Counted only after the token check, so a wrong token can't be told apart from an unknown page.
        $key = 'cron-run:'.$request->ip();
        if (! RateLimiter::attempt($key, self::PER_MINUTE, fn (): bool => true)) {
            return response('', 429, ['Retry-After' => (string) RateLimiter::availableIn($key)]);
        }

        $summary = $cron->run();

        return $summary === null ? response()->noContent() : response()->json($summary);
    }
}
