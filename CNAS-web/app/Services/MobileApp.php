<?php

namespace App\Services;

use App\Models\DevicePushToken;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * "Get the TCC NAV app" (docs/settings.md "Mobile app"): the Android APK link, its version label and an on/off switch,
 * edited on Settings → Mobile app and stored in the settings table (mobile_app.url, mobile_app.version,
 * mobile_app.enabled). Cached until the admin saves. Nothing about the app shows anywhere unless available().
 */
class MobileApp
{
    public const CACHE_KEY = 'settings.mobile_app';

    private const KEYS = ['url' => 'mobile_app.url', 'version' => 'mobile_app.version', 'enabled' => 'mobile_app.enabled'];

    public function __construct(private DeviceDetector $devices) {}

    /**
     * @return array{url: string, version: string, enabled: bool}
     */
    public function settings(): array
    {
        /** @var array<string, string|null> $saved */
        $saved = Cache::rememberForever(self::CACHE_KEY, fn () => Setting::query()
            ->whereIn('key', array_values(self::KEYS))
            ->pluck('value', 'key')
            ->all());

        return [
            'url' => (string) ($saved[self::KEYS['url']] ?? ''),
            'version' => (string) ($saved[self::KEYS['version']] ?? ''),
            'enabled' => ($saved[self::KEYS['enabled']] ?? '0') === '1',
        ];
    }

    /** Switched on and with a link: the download prompt, footer link and Settings cards show. */
    public function available(): bool
    {
        $settings = $this->settings();

        return $settings['enabled'] && $settings['url'] !== '';
    }

    /**
     * @param  array{url: ?string, version: ?string, enabled: bool}  $settings
     */
    public function save(array $settings): void
    {
        DB::transaction(function () use ($settings): void {
            Setting::updateOrCreate(['key' => self::KEYS['url']], ['value' => (string) $settings['url']]);
            Setting::updateOrCreate(['key' => self::KEYS['version']], ['value' => (string) $settings['version']]);
            Setting::updateOrCreate(['key' => self::KEYS['enabled']], ['value' => $settings['enabled'] ? '1' : '0']);
        });

        Cache::forget(self::CACHE_KEY);
    }

    /**
     * Which version of the prompt this browser gets: 'android' (bottom sheet, the APK downloads here), 'ios' (nothing:
     * the app is Android only) or 'desktop' (a QR code to scan with an Android phone). iPadOS that reports itself as a
     * Mac is caught in the browser (app-download.js), which then shows nothing either.
     */
    public function platform(?string $userAgent): string
    {
        return match ($this->devices->detect($userAgent)['os']) {
            'Android' => 'android',
            'iPhone', 'iPad' => 'ios',
            default => 'desktop',
        };
    }

    /** The download link as an SVG QR code (the QR codes feature's renderer), cached per link. */
    public function qrSvg(): string
    {
        $url = $this->settings()['url'];

        return Cache::rememberForever(self::CACHE_KEY.'.qr.'.md5($url), fn () => app(PlaceQrCodes::class)->svg($url));
    }

    /** The phone this user signed in to the app on most recently (its push token), or null. */
    public function deviceFor(?User $user): ?DevicePushToken
    {
        if ($user === null) {
            return null;
        }

        return DevicePushToken::query()->where('user_id', $user->id)->latest('last_seen_at')->first();
    }
}
