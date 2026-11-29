<?php

namespace App\Http\Controllers;

use App\Models\Panorama;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * GET /panorama-data/{file}: the web (4096) and HD (8192) copies of a visible 360° photo, as plain bytes.
 *
 * The host's CDN (`Server: hcdn`) shrinks every image it serves to 1600×800 WebP and the hosting panel can't turn that
 * off, so these copies are sent as application/octet-stream (which its image optimiser leaves alone), with
 * no-transform. The viewer wraps the bytes back into an image/jpeg Blob (panorama-viewer.js). File names change on
 * every replace, so the response is cached for a year. Only files that are the web or HD copy of a visible photo are
 * served: anything else, including hidden photos, the phone copy and thumbnails, is a 404.
 */
class PanoramaDataController extends Controller
{
    public function __invoke(Request $request, string $file): Response
    {
        $path = 'panoramas/'.$file;
        $servable = Panorama::query()
            ->visible()
            ->where(fn ($query) => $query->where('image_path', $path)->orWhere('hd_path', $path))
            ->exists();
        $disk = Storage::disk(Panorama::DISK);
        abort_unless($servable && $disk->exists($path), 404);

        $fullPath = $disk->path($path);
        $response = new BinaryFileResponse($fullPath, 200, [
            'Content-Type' => 'application/octet-stream',
            'Cache-Control' => 'public, max-age=31536000, immutable, no-transform',
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->setEtag(md5($path.'|'.filesize($fullPath).'|'.filemtime($fullPath)));
        $response->setLastModified(new \DateTimeImmutable('@'.filemtime($fullPath)));
        $response->isNotModified($request);

        return $response;
    }
}
