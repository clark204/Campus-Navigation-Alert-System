<?php

namespace App\Services;

use GdImage;
use Imagick;
use RuntimeException;

/**
 * Turns one 360° photo (an equirectangular JPEG) into the JPEG copies the site serves, from the biggest to the
 * smallest, each made from the one before so a big original is held in memory only once. Every copy gets a mild
 * unsharp mask (resizing softens edges) and is a progressive JPEG. Never upscales: a copy is at most as wide as the
 * photo.
 *
 * With the Imagick extension the colour is kept at full resolution (4:4:4). GD, the fallback, always halves it
 * (4:2:0, which smears coloured edges a little) whatever the quality: libgd has no setting for it. Neither writes
 * EXIF, so the copies carry no GPS or camera details.
 */
class PanoramaEncoder
{
    /** GD's unsharp mask: the photo plus half of what a 3×3 Gaussian blur takes away (the weights add up to 1). */
    private const GD_SHARPEN = [
        [-0.03125, -0.0625, -0.03125],
        [-0.0625, 1.375, -0.0625],
        [-0.03125, -0.0625, -0.03125],
    ];

    private readonly bool $imagick;

    /**
     * @param  bool|null  $imagick  Whether to use Imagick; by default when the extension is loaded.
     */
    public function __construct(?bool $imagick = null)
    {
        $this->imagick = $imagick ?? extension_loaded('imagick');
    }

    /** What makes the copies, for the rebuild command's report. */
    public function name(): string
    {
        return $this->imagick ? 'Imagick (full colour, 4:4:4)' : 'GD (colour at half resolution, 4:2:0; install Imagick for 4:4:4)';
    }

    /**
     * The JPEG bytes of each copy, by the same keys. `$copies` must go from the widest to the narrowest.
     *
     * @param  array<string, array{width: int, quality: int}>  $copies
     * @return array<string, string>
     *
     * @throws RuntimeException when the photo can't be read.
     */
    public function encode(string $file, array $copies): array
    {
        if (! $this->imagick) {
            return $this->withGd($file, $copies);
        }
        try {
            return $this->withImagick($file, $copies);
        } catch (\ImagickException|RuntimeException $exception) {
            // Imagick on a shared host often has a small resource policy (policy.xml) that refuses an 8192 photo.
            report($exception);

            return $this->withGd($file, $copies);
        }
    }

    /**
     * @param  array<string, array{width: int, quality: int}>  $copies
     * @return array<string, string>
     */
    private function withGd(string $file, array $copies): array
    {
        $size = @getimagesize($file);
        if ($size === false || $size[2] !== IMAGETYPE_JPEG) {
            throw new RuntimeException('The photo could not be read.');
        }
        // Two pictures of the photo's size are in memory at once (GD uses 4 bytes a pixel), plus GD's working copy
        // while it sharpens: an 8192×4096 photo peaks near 450 MB.
        self::allowMemory($size[0] * $size[1] * 4 * 3);
        $image = @imagecreatefromjpeg($file);
        if (! $image instanceof GdImage) {
            throw new RuntimeException('The photo could not be read.');
        }

        // Each copy is cut from the one before while that is still unsharpened (sharpening twice would add up); the
        // sharpening then works on the copy itself, so no extra full-size picture is needed.
        $sizes = array_values($copies);
        $keys = array_keys($copies);
        $image = $this->gdScaled($image, $sizes[0]['width']);
        $bytes = [];
        foreach ($keys as $index => $key) {
            $next = isset($sizes[$index + 1]) ? $this->gdScaled($image, $sizes[$index + 1]['width']) : null;
            imageconvolution($image, self::GD_SHARPEN, 1, 0);
            imageinterlace($image, true);
            ob_start();
            imagejpeg($image, null, $sizes[$index]['quality']);
            $bytes[$key] = (string) ob_get_clean();
            $image = $next;
        }

        return $bytes;
    }

    /** The picture at most $width wide (the same picture when it is not wider). */
    private function gdScaled(GdImage $image, int $width): GdImage
    {
        if (imagesx($image) <= $width) {
            return $image;
        }
        $height = max(1, (int) round(imagesy($image) * $width / imagesx($image)));
        $copy = imagecreatetruecolor($width, $height);
        imagecopyresampled($copy, $image, 0, 0, 0, 0, $width, $height, imagesx($image), imagesy($image));

        return $copy;
    }

    /**
     * @param  array<string, array{width: int, quality: int}>  $copies
     * @return array<string, string>
     */
    private function withImagick(string $file, array $copies): array
    {
        $image = new Imagick($file);

        $bytes = [];
        foreach ($copies as $key => ['width' => $width, 'quality' => $quality]) {
            if ($image->getImageWidth() > $width) {
                $image->resizeImage($width, (int) round($image->getImageHeight() * $width / $image->getImageWidth()), Imagick::FILTER_LANCZOS, 1);
            }
            $copy = clone $image;
            $copy->unsharpMaskImage(0, 0.8, 0.5, 0.01);
            $copy->stripImage();
            $copy->setImageFormat('jpeg');
            $copy->setImageCompressionQuality($quality);
            $copy->setSamplingFactors(['1x1', '1x1', '1x1']);
            $copy->setInterlaceScheme(Imagick::INTERLACE_JPEG);
            $bytes[$key] = $copy->getImageBlob();
            $copy->clear();
        }
        $image->clear();

        return $bytes;
    }

    /** Raises PHP's memory limit for a big photo (never lowers it). */
    private static function allowMemory(int $bytes): void
    {
        $limit = (string) ini_get('memory_limit');
        // Hosts can disable ini_set() (it is then an undefined function); GD then works within the limit it has.
        if ($limit === '-1' || ! function_exists('ini_set')) {
            return;
        }
        $needed = $bytes + 64 * 1024 * 1024;
        if (ini_parse_quantity($limit) < $needed) {
            ini_set('memory_limit', (string) $needed);
        }
    }
}
