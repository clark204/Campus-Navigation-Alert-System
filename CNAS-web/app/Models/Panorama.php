<?php

namespace App\Models;

use App\Services\CampusMap;
use App\Services\PanoramaImages;
use Database\Factories\PanoramaFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/**
 * A 360° photo point on the map ("street view"). Found by `code` ('pn3'). The photo is a 4096×2048 web copy, an
 * 8192×4096 HD copy when the original is that big, a 2048×1024 phone copy and a thumbnail on the public disk, made by
 * PanoramaImages; the original is kept on the private disk so the copies can be made again.
 *
 * @property string $code
 * @property string $name
 * @property float $latitude
 * @property float $longitude
 * @property int $floor 1 = ground floor.
 * @property float|null $north_offset The direction in the photo that faces north, in degrees clockwise from the photo's centre column. Null until set.
 * @property bool $is_visible Shown to users (GET /api/map). Only possible once north is set.
 * @property string $image_path Path on the public disk.
 * @property string $thumb_path Path on the public disk.
 * @property string|null $phone_path Path on the public disk of the 2048×1024 copy for the mobile app; null for photos added before it existed (php artisan panoramas:phone-copies).
 * @property string|null $hd_path Path on the public disk of the 8192×4096 copy; null when the original is not wider than 4096 (or was not kept).
 * @property string|null $original_path Path on the private disk of the photo as it was uploaded; null for photos added before originals were kept.
 * @property int $copies_version The PanoramaImages::COPIES_VERSION the copies were made with (0: before versions existed).
 */
#[Fillable(['code', 'name', 'latitude', 'longitude', 'floor', 'north_offset', 'is_visible', 'image_path', 'thumb_path', 'phone_path', 'hd_path', 'original_path', 'copies_version'])]
class Panorama extends Model
{
    /** Names fit one line of the admin table, the street view pill and the app (longer ones are cut with "…"). */
    public const NAME_MAX = 60;

    /** @use HasFactory<PanoramaFactory> */
    use HasFactory;

    public const CODE_PREFIX = 'pn';

    /** Files on this disk are served at /storage/…. */
    public const DISK = 'public';

    protected static function booted(): void
    {
        // A photo without north would show its arrows pointing the wrong way, so it is never shown.
        static::saving(function (Panorama $panorama): void {
            if ($panorama->north_offset === null) {
                $panorama->is_visible = false;
            }
        });
        static::saved(fn () => CampusMap::forgetPayload());
        static::deleted(function (Panorama $panorama): void {
            PanoramaImages::deleteFiles($panorama->getAttributes());
            CampusMap::forgetPayload();
        });
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'latitude' => 'float',
            'longitude' => 'float',
            'floor' => 'integer',
            'north_offset' => 'float',
            'is_visible' => 'boolean',
            'copies_version' => 'integer',
        ];
    }

    public function getRouteKeyName(): string
    {
        return 'code';
    }

    /**
     * @param  Builder<Panorama>  $query
     */
    public function scopeVisible(Builder $query): void
    {
        $query->where('is_visible', true)->whereNotNull('north_offset');
    }

    /**
     * The code a new photo gets: one past the highest number in use ('pn10' → 'pn11').
     */
    public static function nextCode(): string
    {
        $highest = static::query()->pluck('code')
            ->map(fn (string $code) => (int) substr($code, strlen(self::CODE_PREFIX)))
            ->max();

        return self::CODE_PREFIX.($highest === null ? 1 : $highest + 1);
    }

    public function hasNorth(): bool
    {
        return $this->north_offset !== null;
    }

    public function imageUrl(): string
    {
        return self::url($this->image_path);
    }

    public function thumbUrl(): string
    {
        return self::url($this->thumb_path);
    }

    /**
     * The copy for phones (the mobile app), or the web copy while the photo has none.
     */
    public function phoneUrl(): string
    {
        return self::url($this->phone_path ?? $this->image_path);
    }

    /**
     * The 8192×4096 copy, or null when the photo has none (its original is not wider than 4096).
     */
    public function hdUrl(): ?string
    {
        return $this->hd_path === null ? null : self::url($this->hd_path);
    }

    /**
     * The web copy through GET /panorama-data/{file} (PanoramaDataController): plain bytes the CDN's image optimiser
     * can't shrink. Only for a visible photo (the route answers 404 for the others).
     */
    public function imageDataUrl(): string
    {
        return self::dataUrl($this->image_path);
    }

    /**
     * The HD copy through GET /panorama-data/{file}, or null when the photo has none.
     */
    public function hdDataUrl(): ?string
    {
        return $this->hd_path === null ? null : self::dataUrl($this->hd_path);
    }

    private static function dataUrl(string $path): string
    {
        return route('panoramas.data', ['file' => basename($path)], false);
    }

    /**
     * A link without the host ('/storage/panoramas/…'): APP_URL is localhost, which a phone on the tunnel can't reach.
     */
    private static function url(string $path): string
    {
        return (string) parse_url(Storage::disk(self::DISK)->url($path), PHP_URL_PATH);
    }
}
