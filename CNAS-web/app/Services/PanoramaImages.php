<?php

namespace App\Services;

use App\Models\Panorama;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Reads a 360° photo (an equirectangular JPEG) and makes the copies the site serves, on the public disk:
 * - an 8192×4096 HD copy, only when the original is wider than 4096 (never upscaled), swapped in by devices that can
 *   show it (photo-sharpen.js);
 * - the 4096×2048 web copy (or the original's size when it is smaller), shown first on the website;
 * - the 2048×1024 phone copy, shown first in the mobile app;
 * - a 640×320 thumbnail.
 * The encoding is PanoramaEncoder (quality 85, progressive, a mild unsharp mask). The original is kept as it was
 * uploaded on the private disk (never served), so `php artisan panoramas:rebuild-copies` can make the copies again
 * with new settings without a second upload.
 */
class PanoramaImages
{
    public const MIN_WIDTH = 2048;

    public const HD_WIDTH = 8192;

    public const WEB_WIDTH = 4096;

    public const PHONE_WIDTH = 2048;

    public const THUMB_WIDTH = 640;

    public const QUALITY = 85;

    private const THUMB_QUALITY = 75;

    /**
     * The copy settings in use. Photos whose copies were made with older settings (panoramas.copies_version) are
     * brought up to date by `php artisan panoramas:rebuild-copies`. Raise it when the settings change.
     */
    public const COPIES_VERSION = 1;

    private const FOLDER = 'panoramas';

    /** The columns holding a photo's copies on the public disk. */
    private const COPY_COLUMNS = ['image_path', 'thumb_path', 'phone_path', 'hd_path'];

    /** Where the originals are kept: the private disk, which the web server does not serve. */
    public const ORIGINALS_DISK = 'local';

    private const ORIGINALS_FOLDER = 'panorama-originals';

    public function __construct(private readonly PanoramaEncoder $encoder) {}

    /**
     * Why a file can't be used as a 360° photo, or null when it can: a JPEG twice as wide as it is tall, at least
     * MIN_WIDTH wide.
     */
    public function problem(string $file): ?string
    {
        $size = @getimagesize($file);
        if ($size === false || $size[2] !== IMAGETYPE_JPEG) {
            return 'it is not a JPEG photo';
        }
        [$width, $height] = $size;
        if ($width !== 2 * $height) {
            return "it is {$width}×{$height}, not a full 360° photo (twice as wide as it is tall)";
        }
        if ($width < self::MIN_WIDTH) {
            return "it is only {$width} pixels wide (at least ".self::MIN_WIDTH.' needed)';
        }

        return null;
    }

    /**
     * Where the photo was taken, from its EXIF GPS, or null when it has none.
     *
     * @return array{latitude: float, longitude: float}|null
     */
    public function position(string $file): ?array
    {
        $exif = @exif_read_data($file);
        if (! is_array($exif) || ! isset($exif['GPSLatitude'], $exif['GPSLongitude'])) {
            return null;
        }
        $latitude = $this->degrees($exif['GPSLatitude'], $exif['GPSLatitudeRef'] ?? 'N');
        $longitude = $this->degrees($exif['GPSLongitude'], $exif['GPSLongitudeRef'] ?? 'E');
        if ($latitude === null || $longitude === null || ($latitude === 0.0 && $longitude === 0.0)) {
            return null;
        }

        return ['latitude' => round($latitude, 8), 'longitude' => round($longitude, 8)];
    }

    /**
     * Makes the copies of a 360° photo on the public disk. The names carry a random part, so new copies never show
     * an old cached image.
     *
     * @return array{image_path: string, thumb_path: string, phone_path: string, hd_path: string|null}
     *
     * @throws RuntimeException when the JPEG can't be decoded.
     */
    public function store(string $file, string $code): array
    {
        $size = @getimagesize($file);
        if ($size === false) {
            throw new RuntimeException('The photo could not be read.');
        }
        $width = $size[0];
        $base = self::FOLDER.'/'.$code.'-'.Str::lower(Str::random(8));
        $copies = [
            'hd_path' => ["{$base}-hd.jpg", min(self::HD_WIDTH, $width), self::QUALITY],
            'image_path' => ["{$base}.jpg", min(self::WEB_WIDTH, $width), self::QUALITY],
            'phone_path' => ["{$base}-phone.jpg", self::PHONE_WIDTH, self::QUALITY],
            'thumb_path' => ["{$base}-thumb.jpg", self::THUMB_WIDTH, self::THUMB_QUALITY],
        ];
        if ($width <= self::WEB_WIDTH) {
            unset($copies['hd_path']);
        }

        $bytes = $this->encoder->encode($file, array_map(fn (array $copy) => ['width' => $copy[1], 'quality' => $copy[2]], $copies));
        $disk = Storage::disk(Panorama::DISK);
        $paths = ['hd_path' => null];
        foreach ($copies as $key => [$path]) {
            $disk->put($path, $bytes[$key]);
            $paths[$key] = $path;
        }

        return $paths;
    }

    /**
     * Makes the copies and the photo's row, and keeps the original; the files are removed again if the row can't be
     * saved.
     *
     * @param  array<string, mixed>  $attributes
     */
    public function create(string $file, array $attributes): Panorama
    {
        $files = $this->filesFor($file, $attributes['code']);
        try {
            return Panorama::create([...$attributes, ...$files]);
        } catch (Throwable $exception) {
            self::deleteFiles($files);
            throw $exception;
        }
    }

    /**
     * Gives a photo point a new photo (a sharper shot of the same spot). Its position, north, name, floor and
     * visibility stay as they are; the old copies and original are deleted once the new ones are saved.
     *
     * @throws RuntimeException when the JPEG can't be decoded.
     */
    public function replace(Panorama $panorama, string $file): void
    {
        $old = $panorama->only([...self::COPY_COLUMNS, 'original_path']);
        $files = $this->filesFor($file, $panorama->code);
        try {
            $panorama->update($files);
        } catch (Throwable $exception) {
            self::deleteFiles($files);
            throw $exception;
        }
        self::deleteFiles($old);
    }

    /**
     * Makes a photo's copies again with the current settings: from its kept original, or (a photo added before
     * originals were kept) from its biggest copy, which then only gets the new encoding, not more pixels.
     *
     * @return string Where the copies were made from: 'original' or 'copy'.
     *
     * @throws RuntimeException when there is nothing left to make them from.
     */
    public function rebuild(Panorama $panorama): string
    {
        $originals = Storage::disk(self::ORIGINALS_DISK);
        $public = Storage::disk(Panorama::DISK);
        [$source, $from] = match (true) {
            $panorama->original_path !== null && $originals->exists($panorama->original_path) => [$originals->path($panorama->original_path), 'original'],
            $panorama->hd_path !== null && $public->exists($panorama->hd_path) => [$public->path($panorama->hd_path), 'copy'],
            $public->exists($panorama->image_path) => [$public->path($panorama->image_path), 'copy'],
            default => throw new RuntimeException("its photo file {$panorama->image_path} is missing"),
        };

        $old = $panorama->only(self::COPY_COLUMNS);
        $paths = $this->store($source, $panorama->code);
        try {
            $panorama->update([...$paths, 'copies_version' => self::COPIES_VERSION]);
        } catch (Throwable $exception) {
            self::deleteFiles($paths);
            throw $exception;
        }
        self::deleteFiles($old);

        return $from;
    }

    /**
     * Makes the phone copy of a photo added before phone copies existed, from its web copy, and returns its path.
     *
     * @throws RuntimeException when the web copy is missing or can't be decoded.
     */
    public function makePhoneCopy(Panorama $panorama): string
    {
        $disk = Storage::disk(Panorama::DISK);
        if (! $disk->exists($panorama->image_path)) {
            throw new RuntimeException("its photo file {$panorama->image_path} is missing");
        }
        $phonePath = preg_replace('/\.jpg$/', '', $panorama->image_path).'-phone.jpg';
        $bytes = $this->encoder->encode($disk->path($panorama->image_path), ['phone' => ['width' => self::PHONE_WIDTH, 'quality' => self::QUALITY]]);
        $disk->put($phonePath, $bytes['phone']);

        return $phonePath;
    }

    /**
     * Deletes the files named in a photo's attributes: its copies on the public disk and its original on the private one.
     *
     * @param  array<string, mixed>  $attributes
     */
    public static function deleteFiles(array $attributes): void
    {
        Storage::disk(Panorama::DISK)->delete(array_values(array_filter(Arr::only($attributes, self::COPY_COLUMNS))));
        if (! empty($attributes['original_path'])) {
            Storage::disk(self::ORIGINALS_DISK)->delete($attributes['original_path']);
        }
    }

    /**
     * The copies, the kept original and the settings version, as the photo's attributes.
     *
     * @return array{image_path: string, thumb_path: string, phone_path: string, hd_path: string|null, original_path: string, copies_version: int}
     */
    private function filesFor(string $file, string $code): array
    {
        $paths = $this->store($file, $code);
        $original = self::ORIGINALS_FOLDER.'/'.$code.'-'.Str::lower(Str::random(8)).'.jpg';
        $stream = fopen($file, 'rb');
        try {
            $saved = Storage::disk(self::ORIGINALS_DISK)->writeStream($original, $stream);
        } finally {
            is_resource($stream) && fclose($stream);
        }
        if (! $saved) {
            self::deleteFiles($paths);
            throw new RuntimeException('The original photo could not be kept.');
        }

        return [...$paths, 'original_path' => $original, 'copies_version' => self::COPIES_VERSION];
    }

    /**
     * EXIF degrees, minutes and seconds (['8/1', '32/1', '2840/100']) as signed decimal degrees.
     */
    private function degrees(mixed $parts, mixed $reference): ?float
    {
        if (! is_array($parts) || count($parts) !== 3) {
            return null;
        }
        $values = [];
        foreach ($parts as $part) {
            $pieces = explode('/', (string) $part);
            if (count($pieces) === 2) {
                if ((float) $pieces[1] === 0.0) {
                    return null;
                }
                $values[] = (float) $pieces[0] / (float) $pieces[1];
            } elseif (is_numeric($part)) {
                $values[] = (float) $part;
            } else {
                return null;
            }
        }
        $degrees = $values[0] + $values[1] / 60 + $values[2] / 3600;

        return in_array(strtoupper((string) $reference), ['S', 'W'], true) ? -$degrees : $degrees;
    }
}
