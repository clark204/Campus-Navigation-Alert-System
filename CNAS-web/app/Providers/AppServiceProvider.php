<?php

namespace App\Providers;

use App\Enums\EmailCodePurpose;
use App\Enums\RoomType;
use App\Enums\SafetyStatus;
use App\Http\Controllers\Auth\RegisterController;
use App\Models\Alert;
use App\Models\EmergencyContact;
use App\Models\Room;
use App\Models\SafetyCheck;
use App\Services\ContactDetails;
use App\Services\EmailCodes;
use App\Services\LiveUpdates;
use App\Services\MobileApp;
use App\Services\PasswordRecovery;
use App\Services\SafetyAnswerer;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Pagination\Paginator;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\View\View as ViewInstance;
use Symfony\Component\HttpFoundation\Response;

class AppServiceProvider extends ServiceProvider
{
    /** Saved and recent places listed on the portal home; the rest are on the Saved places page. */
    public const HOME_PLACES = 5;

    /** Notifications listed in the top bar bell (newest first). */
    public const BELL_NOTIFICATIONS = 8;

    /** The College of Information Technology (colleges.id): its users see the map's IT rooms on the portal home. */
    public const IT_COLLEGE = 'C01';

    /**
     * Push token calls (POST and DELETE /api/push-tokens) one IP address may send a minute. Every app start sends one, so
     * this is a ceiling for the campus network, not a per-person limit (that is per phone: 10 a minute, 60 an hour).
     */
    public const PUSH_TOKENS_PER_IP_PER_MINUTE = 120;

    /**
     * The app's admin API (`throttle:admin-api` in routes/api.php), per signed-in account and tier: reads are polled
     * (the live view every 15 s, dashboards), changes are tighter, and the ones that reach everyone or can't be undone
     * are the tightest. Each tier: [per minute, per hour].
     *
     * @var array<string, array{0: int, 1: int}>
     */
    public const ADMIN_API_LIMITS = [
        'read' => [120, 3000],
        'write' => [30, 300],
        'sensitive' => [5, 30],
    ];

    /** The admin API routes in the "sensitive" tier: send an alert, delete an account, set a temporary password. */
    public const ADMIN_API_SENSITIVE_ROUTES = ['api.alerts.store', 'api.admin.accounts.destroy', 'api.admin.accounts.password'];

    /** Registration requests (COR uploads, and separately the last step) one IP address may send a minute. */
    public const REGISTRATION_PER_IP_PER_MINUTE = 60;

    /**
     * Register any application services.
     */
    public function register(): void
    {
        // One per request: a live page's controller sets the version the bell's composer then prints (LiveUpdates).
        $this->app->scoped(LiveUpdates::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureRateLimiting();

        // Every paged list uses the site's own pages bar (resources/views/pagination/pages.blade.php). Laravel's
        // built-in Tailwind view lives in vendor/, which Tailwind 4 doesn't scan, so its classes were never built.
        Paginator::defaultView('pagination.pages');
        Paginator::defaultSimpleView('pagination.pages');

        // Password::defaults() (the admin's "Change password"): the same strength registration asks for.
        Password::defaults(fn () => Password::min(8)->letters()->numbers());

        // Site footer and portal Help & contact page: the contact details the admin saved on /admin/settings.
        View::composer(['partials.contact-details', 'portal.contact-list'], fn (ViewInstance $view) => $view->with('contact', app(ContactDetails::class)->all()));

        // "Get the TCC NAV app" (docs/settings.md "Mobile app"): the download prompt, the footer and landing links and the
        // Settings cards. $appDownload is null while the switch is off or the link is empty, so nothing renders.
        View::composer(['partials.app-download', 'partials.app-download-link', 'partials.app-download-card'], function (ViewInstance $view) {
            $mobileApp = app(MobileApp::class);
            if (! $mobileApp->available()) {
                $view->with('appDownload', null);

                return;
            }

            $platform = $mobileApp->platform(request()->userAgent());
            $view->with('appDownload', [
                ...$mobileApp->settings(),
                'platform' => $platform,
                'qr' => $platform === 'desktop' ? $mobileApp->qrSvg() : null,
            ]);
        });
        View::composer('partials.app-download-card', fn (ViewInstance $view) => $view->with('appDevice', app(MobileApp::class)->deviceFor(request()->user())));

        // Portal home: the emergency numbers the admin shows on /admin/settings (none = the block is hidden).
        View::composer('portal.dashboard-page', fn (ViewInstance $view) => $view->with('emergencyContacts', EmergencyContact::listed()));

        // Portal home (both portals): the signed-in user's newest saved and recent places, the office rooms on the map,
        // and for an IT college user the map's IT rooms (rooms.is_it) by building. All real data, no placeholders.
        View::composer('portal.dashboard-page', function (ViewInstance $view) {
            $user = request()->user();
            $view->with([
                'savedPlaces' => $user->savedRooms()->with('building')->limit(self::HOME_PLACES)->get(),
                'recentPlaces' => $user->recentRooms()->with('building')->limit(self::HOME_PLACES)->get(),
                'offices' => Room::query()->where('type', RoomType::Office)->with('building')->orderBy('name')->get(),
                'collegeRooms' => $user->college?->id === self::IT_COLLEGE
                    ? Room::query()->where('is_it', true)->with('building')->orderBy('name')->get()
                        ->sortBy(fn (Room $room) => $room->locationLabel().' '.$room->name, SORT_NATURAL | SORT_FLAG_CASE)
                        ->groupBy(fn (Room $room) => $room->locationLabel())
                    : collect(),
            ]);
        });

        // Settings → My account → Email (admin and portals): a pending email change waits for the code sent to it.
        View::composer('partials.account-email-form', function (ViewInstance $view) {
            $codes = app(EmailCodes::class);
            $user = request()->user();
            $emailChange = $codes->current($user, EmailCodePurpose::ChangeEmail);

            $view->with([
                'emailChange' => $emailChange,
                'emailChangeUsable' => $codes->usable($emailChange),
                'emailChangeResendIn' => $emailChange ? $codes->secondsUntilResend($user, EmailCodePurpose::ChangeEmail) : 0,
            ]);
        });

        // The notification bell in the top bar (admin and portals): the unread count and the newest few.
        View::composer('partials.notification-bell', function (ViewInstance $view) {
            $user = request()->user();
            $live = app(LiveUpdates::class);

            $view->with([
                'user' => $user,
                'unreadCount' => $user->unreadNotifications()->count(),
                'notifications' => $user->notifications()->limit(self::BELL_NOTIFICATIONS)->get(),
                // The page polls (live-page.js): a live page asks its own URL, any other page only the bell.
                'liveVersion' => $live->version($user),
                'liveUrl' => $live->watching() ? null : route('notifications.live'),
            ]);
        });

        // The emergency banner and alarm takeover are on every page (the layouts include them).
        View::composer('partials.alerts', function (ViewInstance $view) {
            $alert = Alert::current();
            $who = SafetyAnswerer::existing(request());

            // This user's (or guest's) answer for the active alert: "I'm safe" or "I need help" (null when none).
            $answer = $who !== null && $alert?->isActive()
                ? SafetyCheck::where('alert_id', $alert->id)->forAnswerer($who)->value('status')
                : null;

            $view->with([
                'alert' => $alert,
                // "I'm safe" and "I need help" are only asked during an emergency (no check-in for other levels). Guests
                // answer too: a visitor in danger needs no account (SafetyAnswerer). The buttons are always in the
                // page, hidden unless the active alert is an emergency: an emergency that arrives by poll after the
                // page loaded shows them (resources/js/alerts showsSafeButton).
                'canMarkSafe' => true,
                'showsAnswers' => $alert?->isActive() === true && $alert->isEmergency(),
                'isGuest' => request()->user() === null,
                'markedSafe' => $answer === SafetyStatus::Safe,
                'askedForHelp' => $answer === SafetyStatus::NeedHelp,
            ]);
        });
    }

    /** "I'm safe" / "I need help" / help pings from one IP (the campus Wi-Fi is one IP), each a minute. */
    public const SAFETY_ANSWERS_PER_IP_PER_MINUTE = 300;

    /**
     * @return list<Limit>
     */
    private function safetyAnswerLimits(Request $request, string $name, int $perMinute): array
    {
        $who = $request->user()?->id !== null ? 'user:'.$request->user()->id : 'session:'.hash('sha256', $request->hasSession() ? $request->session()->getId() : (string) $request->ip());

        return [
            Limit::perMinute($perMinute)->by("{$name}:{$who}"),
            Limit::perMinute(self::SAFETY_ANSWERS_PER_IP_PER_MINUTE)->by("{$name}:ip:".$request->ip()),
        ];
    }

    private function configureRateLimiting(): void
    {
        // Registration (web and API). A whole class can register together on campus Wi-Fi, which is one IP address, so
        // each student has their own bucket: COR uploads by the uploaded file (uploading the same COR again counts
        // together), the last step by the registration draft (session on the web, draft_token in the API). A high
        // per-IP ceiling stays for anyone sending many different files (deploy-review #3). COR uploads get their own
        // buckets so a student who re-uploads isn't locked out of the last step.
        RateLimiter::for('register-cor', fn (Request $request) => $this->registrationLimits(
            $request, 'register-cor', $this->uploadedFileHash($request, 'cor'), 'Too many COR uploads.',
        ));

        RateLimiter::for('register', fn (Request $request) => $this->registrationLimits(
            $request, 'register', $this->fromRequestOrSession($request, 'draft_token', RegisterController::DRAFT_TOKEN), 'Too many sign-up attempts.',
        ));

        // Emailed codes (EmailCodes): sending and checking, per user and per IP. EmailCodes itself already waits
        // RESEND_SECONDS between codes and locks a code after MAX_ATTEMPTS wrong tries; these stop anyone working
        // around that with many codes or many accounts. The per-IP caps are high: the whole campus can share one IP.
        // The Settings email change has its own buckets so its message shows on that form (accountEmail bag).
        $emailCodeLimits = [
            'email-code-send' => [10, 'hour', 30, 'Too many codes asked for.'],
            'email-code-verify' => [10, 'minute', 60, 'Too many tries.'],
        ];
        foreach ($emailCodeLimits as $name => [$perUser, $userWindow, $perIpPerMinute, $message]) {
            foreach (['' => 'default', 'settings-' => 'accountEmail'] as $prefix => $bag) {
                RateLimiter::for($prefix.$name, fn (Request $request) => $this->perUserAndIpLimits(
                    $request, $prefix.$name, $perUser, $userWindow, $perIpPerMinute, $message, $bag,
                ));
            }
        }

        // "Ask TCC NAV" questions, per person (each one costs gateway tokens): config assistant.per_minute and per_day.
        RateLimiter::for('assistant', fn (Request $request) => [
            Limit::perMinute((int) config('assistant.per_minute', 5))
                ->by('assistant:minute:'.$request->user()?->id)
                ->response(fn (Request $request, array $headers) => response()->json([
                    'message' => 'You’re asking quickly. Wait a minute, then try again.',
                    'limit' => 'minute',
                ], 429, $headers)),
            Limit::perDay((int) config('assistant.per_day', 30))
                ->by('assistant:day:'.$request->user()?->id)
                ->response(fn (Request $request, array $headers) => response()->json([
                    'message' => 'You’ve asked '.config('assistant.per_day', 30).' questions today, the daily limit. Please try again tomorrow, or use Help & contact.',
                    'limit' => 'day',
                ], 429, $headers)),
        ]);

        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(5)
            ->by(Str::transliterate(Str::lower($request->string('login')->trim()).'|'.$request->ip()))
            ->response(fn (Request $request, array $headers) => $this->tooManyAttempts(
                $request, $headers, 'Too many sign-in attempts.', 'login',
            )));

        // "Continue with Google" (website and app) and linking it: the sign-in limit, 5 a minute, per browser session,
        // app device or signed-in user and route (there is no typed login to key on), plus 30 a minute per IP: the whole
        // campus can share one IP.
        RateLimiter::for('google-login', fn (Request $request) => $this->perKeyAndIpLimits(
            $request, 'google-login', $request->route()?->getName().'|'.$this->googleSignInKey($request),
            Limit::perMinute(5), 30, 'Too many sign-in attempts.', 'login',
        ));

        // The app's push token (POST/DELETE /api/push-tokens), sent on every app start. Per token, plus a high per-IP
        // ceiling: the whole campus can share one IP.
        // "I'm safe", "I need help" and the help ping on the website, guests included (docs/alerts.md). Per account, or
        // per session for a guest, since the whole campus shares one IP; a high per-IP ceiling for sessions thrown away.
        RateLimiter::for('safety-answers', fn (Request $request) => $this->safetyAnswerLimits($request, 'safety-answers', 10));
        RateLimiter::for('safety-ping', fn (Request $request) => $this->safetyAnswerLimits($request, 'safety-ping', 12));

        RateLimiter::for('push-tokens', fn (Request $request) => [
            Limit::perMinute(10)->by('push-tokens:token:'.hash('sha256', (string) $request->input('expo_token'))),
            Limit::perHour(60)->by('push-tokens:token-hour:'.hash('sha256', (string) $request->input('expo_token'))),
            Limit::perMinute(self::PUSH_TOKENS_PER_IP_PER_MINUTE)->by('push-tokens:ip:'.$request->ip()),
        ]);

        // The app's admin API: the admin's console, the alert senders' send and end screens and the help queue
        // (deploy-review #27). Per account and route (these routes need a bearer token), in three tiers (ADMIN_API_LIMITS).
        RateLimiter::for('admin-api', function (Request $request): array {
            $tier = match (true) {
                in_array($request->route()?->getName(), self::ADMIN_API_SENSITIVE_ROUTES, true) => 'sensitive',
                $request->isMethodSafe() => 'read',
                default => 'write',
            };
            [$perMinute, $perHour] = self::ADMIN_API_LIMITS[$tier];
            // One bucket per route, so deleting accounts never holds up sending an alert or "All clear".
            $key = "admin-api:{$tier}:".$request->route()?->getName().':'.($request->user()?->getAuthIdentifier() ?? $request->ip());
            $message = $tier === 'read' ? 'Too many requests.' : 'Too many changes.';
            $tooMany = fn (Request $request, array $headers) => $this->tooManyAttempts($request, $headers, $message);

            return [
                Limit::perMinute($perMinute)->by($key.':minute')->response($tooMany),
                Limit::perHour($perHour)->by($key.':hour')->response($tooMany),
            ];
        });

        // Password recovery (PasswordRecovery). Per login (email or student ID: the API sends it, the web reset page
        // keeps it in the session) and per IP. The per-IP caps are high on purpose: the whole campus can share one IP.
        RateLimiter::for('password-forgot', fn (Request $request) => $this->perKeyAndIpLimits(
            $request, 'password-forgot', $this->recoveryLogin($request), Limit::perHour(5), 30, 'Too many reset codes asked for.', 'login',
        ));
        // Step 1 (the code) per login; step 2 (the new password) per reset grant, which the API sends instead of a login.
        RateLimiter::for('password-reset', fn (Request $request) => $this->perKeyAndIpLimits(
            $request, 'password-reset', $this->recoveryLogin($request) ?: $this->fromRequestOrSession($request, 'reset_token', PasswordRecovery::SESSION_GRANT),
            Limit::perMinute(10), 60, 'Too many tries.', 'code',
        ));
    }

    /**
     * Who a Google sign-in attempt counts against: the signed-in user (linking), else the browser session (website),
     * else the device name the app sends.
     */
    private function googleSignInKey(Request $request): string
    {
        return match (true) {
            $request->user() !== null => 'user:'.$request->user()->getAuthIdentifier(),
            $request->hasSession() => 'session:'.$request->session()->getId(),
            default => 'device:'.Str::lower(trim((string) $request->input('device_name'))),
        };
    }

    /**
     * A value the API sends as $input and the web keeps in the session under $sessionKey.
     */
    private function fromRequestOrSession(Request $request, string $input, string $sessionKey): string
    {
        $value = $request->input($input) ?? ($request->hasSession() ? $request->session()->get($sessionKey) : null);

        return trim((string) $value);
    }

    /**
     * The email or student ID a password reset is for: from the request (API, "Forgot password?") or from the session
     * (the web reset page).
     */
    private function recoveryLogin(Request $request): string
    {
        return Str::transliterate(Str::lower($this->fromRequestOrSession($request, 'login', PasswordRecovery::SESSION_LOGIN)));
    }

    /**
     * One limit keyed by $key (a login or a recovery token) and a per-minute cap per IP.
     *
     * @return list<Limit>
     */
    private function perKeyAndIpLimits(Request $request, string $name, string $key, Limit $perKey, int $perIpPerMinute, string $message, string $errorKey): array
    {
        $tooMany = fn (Request $request, array $headers) => $this->tooManyAttempts($request, $headers, $message, $errorKey);

        return [
            $perKey->by("{$name}:key:".hash('sha256', $key))->response($tooMany),
            Limit::perMinute($perIpPerMinute)->by("{$name}:ip:".$request->ip())->response($tooMany),
        ];
    }

    /**
     * Per student ($key: a file hash or a draft token, together with the IP): 5 a minute and 20 an hour. Per IP:
     * REGISTRATION_PER_IP_PER_MINUTE, enough for a class registering together.
     *
     * @return list<Limit>
     */
    private function registrationLimits(Request $request, string $name, string $key, string $message): array
    {
        $tooMany = fn (Request $request, array $headers) => $this->tooManyAttempts($request, $headers, $message);
        $student = hash('sha256', $request->ip().'|'.$key);

        return [
            Limit::perMinute(5)->by("{$name}:minute:{$student}")->response($tooMany),
            Limit::perHour(20)->by("{$name}:hour:{$student}")->response($tooMany),
            Limit::perMinute(self::REGISTRATION_PER_IP_PER_MINUTE)->by("{$name}:ip:".$request->ip())->response($tooMany),
        ];
    }

    /**
     * The SHA-256 of an uploaded file, or '' when there is none (those requests share one bucket per IP).
     */
    private function uploadedFileHash(Request $request, string $input): string
    {
        $file = $request->file($input);

        return $file instanceof UploadedFile && $file->isValid() ? (string) hash_file('sha256', $file->getRealPath()) : '';
    }

    /**
     * @param  'minute'|'hour'  $userWindow
     * @return list<Limit>
     */
    private function perUserAndIpLimits(Request $request, string $name, int $perUser, string $userWindow, int $perIpPerMinute, string $message, string $errorBag): array
    {
        $tooMany = fn (Request $request, array $headers) => $this->tooManyAttempts($request, $headers, $message, 'code', $errorBag);
        $userKey = "{$name}:user:".$request->user()?->getAuthIdentifier();

        return [
            ($userWindow === 'hour' ? Limit::perHour($perUser) : Limit::perMinute($perUser))->by($userKey)->response($tooMany),
            Limit::perMinute($perIpPerMinute)->by("{$name}:ip:".$request->ip())->response($tooMany),
        ];
    }

    /**
     * JSON 429 for the API; for the web, back to the form with the message.
     *
     * @param  array<string, string|int>  $headers
     */
    private function tooManyAttempts(Request $request, array $headers, string $message, string $errorKey = 'form', string $errorBag = 'default'): Response
    {
        $seconds = (int) $headers['Retry-After'];
        $fullMessage = $message.' Please try again in '.$seconds.' seconds.';

        if ($request->is('api/*') || $request->expectsJson()) {
            return response()->json(['message' => $fullMessage], 429, $headers);
        }

        // "throttle" lets a page show the wait as a live countdown (the sign-in page, resources/js/retry-countdown.js).
        return back()
            ->withInput($request->except('password', 'password_confirmation'))
            ->withErrors([$errorKey => $fullMessage], $errorBag)
            ->with('throttle', ['key' => $errorKey, 'message' => $message, 'seconds' => $seconds]);
    }
}
