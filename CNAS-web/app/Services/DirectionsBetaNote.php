<?php

namespace App\Services;

use App\Models\Setting;
use Illuminate\Support\Facades\Cache;

/**
 * "Beta: directions may be off by a few meters under trees" on /navigate and the app's navigation screen
 * (docs/navigation.md). On until the admin turns it off on Settings → Directions. Stored in the settings table
 * (navigation.beta_note) and cached until the admin saves. The app gets it with the map (GET /api/map, meta).
 */
class DirectionsBetaNote
{
    public const TEXT = 'Beta: directions may be off by a few meters under trees.';

    public const CACHE_KEY = 'settings.navigation_beta_note';

    private const KEY = 'navigation.beta_note';

    public function shown(): bool
    {
        // Only a saved "0" hides it: a new site shows the note.
        return Cache::rememberForever(self::CACHE_KEY, fn (): string => (string) (Setting::find(self::KEY)?->value ?? '1')) !== '0';
    }

    public function save(bool $shown): void
    {
        Setting::updateOrCreate(['key' => self::KEY], ['value' => $shown ? '1' : '0']);

        Cache::forget(self::CACHE_KEY);
    }
}
