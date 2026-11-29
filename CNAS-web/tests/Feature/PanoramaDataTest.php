<?php

namespace Tests\Feature;

use App\Models\Building;
use App\Models\Panorama;
use App\Services\PanoramaImages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * GET /panorama-data/{file}: the 360° web and HD copies as plain bytes, so the host's CDN can't shrink them to
 * 1600×800 (PanoramaDataController). Only the web and HD copies of visible photos are served.
 */
class PanoramaDataTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(Panorama::DISK);
        Storage::fake(PanoramaImages::ORIGINALS_DISK);
    }

    private function photo(bool $visible = true): Panorama
    {
        $factory = Panorama::factory()->state([
            'image_path' => 'panoramas/pn1-abc.jpg',
            'thumb_path' => 'panoramas/pn1-abc-thumb.jpg',
            'phone_path' => 'panoramas/pn1-abc-phone.jpg',
            'hd_path' => 'panoramas/pn1-abc-hd.jpg',
        ]);
        foreach (['pn1-abc.jpg', 'pn1-abc-thumb.jpg', 'pn1-abc-phone.jpg', 'pn1-abc-hd.jpg'] as $name) {
            Storage::disk(Panorama::DISK)->put("panoramas/{$name}", "bytes of {$name}");
        }

        return ($visible ? $factory->visible() : $factory)->create();
    }

    public function test_the_web_and_hd_copies_are_sent_as_plain_bytes_the_cdn_leaves_alone(): void
    {
        $this->photo();

        foreach (['pn1-abc.jpg', 'pn1-abc-hd.jpg'] as $name) {
            $response = $this->get("/panorama-data/{$name}")->assertOk();

            $this->assertSame("bytes of {$name}", $response->streamedContent());
            $this->assertSame('application/octet-stream', $response->headers->get('Content-Type'));
            $cache = $response->headers->get('Cache-Control');
            foreach (['public', 'max-age=31536000', 'immutable', 'no-transform'] as $part) {
                $this->assertStringContainsString($part, $cache);
            }
            $this->assertNotEmpty($response->headers->get('ETag'));
            // No session: nothing the CDN would refuse to cache.
            $response->assertCookieMissing(config('session.cookie'));
        }
    }

    public function test_a_known_etag_gets_not_modified(): void
    {
        $this->photo();
        $etag = $this->get('/panorama-data/pn1-abc-hd.jpg')->headers->get('ETag');

        $this->get('/panorama-data/pn1-abc-hd.jpg', ['If-None-Match' => $etag])->assertStatus(304);
    }

    public function test_only_the_web_and_hd_copies_of_visible_photos_are_served(): void
    {
        $this->photo();
        Storage::disk(Panorama::DISK)->put('panoramas/stray.jpg', 'not a photo point');

        $this->get('/panorama-data/pn1-abc-thumb.jpg')->assertNotFound();
        $this->get('/panorama-data/pn1-abc-phone.jpg')->assertNotFound();
        $this->get('/panorama-data/stray.jpg')->assertNotFound();
        $this->get('/panorama-data/missing.jpg')->assertNotFound();
        $this->get('/panorama-data/..%2F..%2F.env')->assertNotFound();
        $this->get('/panorama-data/pn1-abc.png')->assertNotFound();
    }

    public function test_a_hidden_photo_is_not_served(): void
    {
        $this->photo(visible: false);

        $this->get('/panorama-data/pn1-abc.jpg')->assertNotFound();
        $this->get('/panorama-data/pn1-abc-hd.jpg')->assertNotFound();
    }

    public function test_the_map_points_the_web_and_hd_copies_at_the_data_route(): void
    {
        Building::factory()->campus()->create();
        $photo = $this->photo();

        $properties = $this->getJson(route('api.map'))->assertOk()->json('data.panoramas.features.0.properties');

        $this->assertSame('/panorama-data/pn1-abc.jpg', $properties['image']);
        $this->assertSame('/panorama-data/pn1-abc-hd.jpg', $properties['hd']);
        // The small copies stay normal images.
        $this->assertSame($photo->phoneUrl(), $properties['phone']);
        $this->assertSame($photo->thumbUrl(), $properties['thumb']);
    }
}
