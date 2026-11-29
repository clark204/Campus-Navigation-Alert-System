<?php

namespace Tests\Feature;

use App\Models\Panorama;
use App\Services\PanoramaImages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Support\PanoramaFixture;
use Tests\TestCase;

/**
 * Phones get a smaller copy of each 360° photo (2048×1024, about a third of the 4096 web copy) to spare mobile data.
 * New photos get one when they are added; php artisan panoramas:phone-copies makes them for photos added before.
 */
class PanoramaPhoneCopiesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(Panorama::DISK);
        Storage::fake(PanoramaImages::ORIGINALS_DISK);
    }

    private function photoWithWebCopy(string $code): Panorama
    {
        Storage::disk(Panorama::DISK)->put("panoramas/{$code}-abc.jpg", PanoramaFixture::jpeg(4096, 2048, gps: null));

        return Panorama::factory()->create(['code' => $code, 'image_path' => "panoramas/{$code}-abc.jpg", 'phone_path' => null]);
    }

    public function test_photos_added_before_get_a_phone_copy_from_their_web_copy(): void
    {
        $photo = $this->photoWithWebCopy('pn5');

        $this->artisan('panoramas:phone-copies')
            ->expectsOutput('Phone copies made: pn5.')
            ->assertSuccessful();

        $photo->refresh();
        $this->assertNotNull($photo->phone_path);
        $this->assertSame([2048, 1024], array_slice(getimagesize(Storage::disk(Panorama::DISK)->path($photo->phone_path)), 0, 2));
        $this->assertStringStartsWith('/storage/panoramas/pn5-', $photo->phoneUrl());
        $this->assertStringEndsWith('-phone.jpg', $photo->phoneUrl());
    }

    public function test_running_it_again_leaves_photos_that_have_one(): void
    {
        $this->photoWithWebCopy('pn5');
        $this->artisan('panoramas:phone-copies')->assertSuccessful();
        $files = Storage::disk(Panorama::DISK)->allFiles();

        $this->artisan('panoramas:phone-copies')
            ->expectsOutput('Phone copies made: none.')
            ->assertSuccessful();

        $this->assertSame($files, Storage::disk(Panorama::DISK)->allFiles());
    }

    public function test_a_photo_whose_web_copy_is_missing_is_reported_and_the_rest_are_made(): void
    {
        Panorama::factory()->create(['code' => 'pn1', 'image_path' => 'panoramas/pn1-gone.jpg', 'phone_path' => null]);
        $this->photoWithWebCopy('pn2');

        $this->artisan('panoramas:phone-copies')
            ->expectsOutput('Skipped pn1: its photo file panoramas/pn1-gone.jpg is missing.')
            ->expectsOutput('Phone copies made: pn2.')
            ->assertSuccessful();

        $this->assertNull(Panorama::query()->where('code', 'pn1')->value('phone_path'));
    }

    public function test_deleting_a_photo_deletes_its_phone_copy(): void
    {
        $photo = $this->photoWithWebCopy('pn5');
        $this->artisan('panoramas:phone-copies')->assertSuccessful();
        $phonePath = $photo->refresh()->phone_path;

        $photo->delete();

        Storage::disk(Panorama::DISK)->assertMissing($phonePath);
    }
}
