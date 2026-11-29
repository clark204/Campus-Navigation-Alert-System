<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Building;
use App\Models\Panorama;
use App\Models\User;
use App\Services\PanoramaEncoder;
use App\Services\PanoramaImages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\PanoramaFixture;
use Tests\TestCase;

/**
 * Sharper 360° photos: an HD copy when the original is wider than 4096 (never upscaled), sharper encoding
 * (quality 85, progressive, unsharp mask), the original kept so the copies can be made again, "Replace photo" for a
 * new shot of a spot (one at a time, many by file name, or from a folder), and panoramas:rebuild-copies.
 */
class PanoramaSharpCopiesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(Panorama::DISK);
        Storage::fake(PanoramaImages::ORIGINALS_DISK);
        Building::factory()->campus()->create();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    /** The size of a copy on the public disk. */
    private function copySize(?string $path): array
    {
        $this->assertNotNull($path);

        return array_slice(getimagesize(Storage::disk(Panorama::DISK)->path($path)), 0, 2);
    }

    /** Whether a JPEG is progressive, and its chroma sampling ('2x2' = 4:2:0, '1x1' = 4:4:4), from its frame header. */
    private function jpegFrame(string $bytes): array
    {
        for ($i = 2; $i < strlen($bytes) - 12;) {
            if (ord($bytes[$i]) !== 0xFF) {
                $i++;

                continue;
            }
            $marker = ord($bytes[$i + 1]);
            if (in_array($marker, [0xC0, 0xC1, 0xC2], true)) {
                $luma = ord($bytes[$i + 11]);

                return ['progressive' => $marker === 0xC2, 'sampling' => ($luma >> 4).'x'.($luma & 15)];
            }
            $i += 2 + unpack('n', substr($bytes, $i + 2, 2))[1];
        }
        $this->fail('No JPEG frame header found.');
    }

    private function uploaded(int $width): Panorama
    {
        $this->actingAs($this->admin())->post(route('admin.panoramas.store'), [
            'idempotency_key' => (string) Str::uuid(),
            'photo' => PanoramaFixture::upload('walk.jpg', $width, intdiv($width, 2)),
        ])->assertRedirect();

        return Panorama::query()->latest('id')->firstOrFail();
    }

    public function test_an_original_wider_than_4096_also_gets_an_hd_copy_at_its_own_size(): void
    {
        $photo = $this->uploaded(4400);

        $this->assertSame([4400, 2200], $this->copySize($photo->hd_path));
        $this->assertSame([4096, 2048], $this->copySize($photo->image_path));
        $this->assertSame([2048, 1024], $this->copySize($photo->phone_path));
        $this->assertStringEndsWith('-hd.jpg', $photo->hdUrl());
        $this->assertSame(PanoramaImages::COPIES_VERSION, $photo->copies_version);
    }

    public function test_an_original_of_4096_or_less_gets_no_hd_copy_and_is_never_enlarged(): void
    {
        $photo = $this->uploaded(2048);

        $this->assertNull($photo->hd_path);
        $this->assertNull($photo->hdUrl());
        $this->assertSame([2048, 1024], $this->copySize($photo->image_path));
    }

    public function test_copies_are_progressive_jpegs_without_exif(): void
    {
        $photo = $this->uploaded(4400);

        foreach ([$photo->hd_path, $photo->image_path, $photo->phone_path, $photo->thumb_path] as $path) {
            $bytes = Storage::disk(Panorama::DISK)->get($path);
            $this->assertTrue($this->jpegFrame($bytes)['progressive'], $path);
            $this->assertStringNotContainsString("Exif\0\0", $bytes, $path);
        }
    }

    public function test_imagick_keeps_the_colour_at_full_resolution(): void
    {
        if (! extension_loaded('imagick')) {
            $this->markTestSkipped('The Imagick extension is not installed here; GD always writes 4:2:0.');
        }
        $file = PanoramaFixture::file(sys_get_temp_dir(), 'imagick-'.uniqid().'.jpg', 2048, 1024);
        $this->beforeApplicationDestroyed(fn () => File::delete($file));

        $bytes = (new PanoramaEncoder(imagick: true))->encode($file, ['web' => ['width' => 2048, 'quality' => 85]])['web'];

        $this->assertSame(['progressive' => true, 'sampling' => '1x1'], $this->jpegFrame($bytes));
    }

    public function test_the_original_is_kept_privately_and_deleted_with_the_photo(): void
    {
        $photo = $this->uploaded(2048);
        $originals = Storage::disk(PanoramaImages::ORIGINALS_DISK);

        $this->assertTrue($originals->exists($photo->original_path));
        $this->assertSame([2048, 1024], array_slice(getimagesize($originals->path($photo->original_path)), 0, 2));
        // The original keeps its GPS, so it never goes on the public disk.
        $this->assertFalse(Storage::disk(Panorama::DISK)->exists($photo->original_path));

        $this->actingAs($this->admin())->delete(route('admin.panoramas.destroy', $photo))->assertRedirect();

        $this->assertSame([], $originals->allFiles());
        $this->assertSame([], Storage::disk(Panorama::DISK)->allFiles());
    }

    public function test_the_map_sends_the_hd_copy_to_show_after_the_first_copy(): void
    {
        $sharp = $this->uploaded(4400);
        $sharp->update(['north_offset' => 0, 'is_visible' => true]);
        $plain = $this->uploaded(2048);
        $plain->update(['north_offset' => 0, 'is_visible' => true]);

        $photos = collect($this->getJson(route('api.map'))->assertOk()->json('data.panoramas.features'))->keyBy('properties.id');

        $this->assertSame($sharp->hdDataUrl(), $photos[$sharp->code]['properties']['hd']);
        // Empty properties are left out of the map.
        $this->assertArrayNotHasKey('hd', $photos[$plain->code]['properties']);
    }

    public function test_replacing_a_photo_keeps_its_position_north_name_and_visibility(): void
    {
        $photo = $this->uploaded(2048);
        $photo->update(['name' => 'Main walkway', 'latitude' => 8.5413, 'longitude' => 124.7481, 'north_offset' => 123.5, 'is_visible' => true]);
        $old = Storage::disk(Panorama::DISK)->allFiles();
        $oldOriginal = $photo->original_path;

        $this->actingAs($this->admin())
            ->postJson(route('admin.panoramas.replace', $photo), ['photo' => PanoramaFixture::upload('p1.jpg', 4400, 2200, gps: null)])
            ->assertOk()
            ->assertJson(['code' => $photo->code, 'width' => 4400]);

        $photo->refresh();
        $this->assertSame(['Main walkway', 8.5413, 124.7481, 123.5, true], [$photo->name, $photo->latitude, $photo->longitude, $photo->north_offset, $photo->is_visible]);
        $this->assertSame([4400, 2200], $this->copySize($photo->hd_path));
        // New names, so no old copy is shown from a cache; the old files are gone.
        $this->assertSame([], array_intersect($old, Storage::disk(Panorama::DISK)->allFiles()));
        $this->assertFalse(Storage::disk(PanoramaImages::ORIGINALS_DISK)->exists($oldOriginal));
        $this->assertTrue(Storage::disk(PanoramaImages::ORIGINALS_DISK)->exists($photo->original_path));
    }

    public function test_the_list_offers_replace_on_each_photo_and_for_many_at_once(): void
    {
        $photo = $this->uploaded(2048);

        $this->actingAs($this->admin())->get(route('admin.panoramas.index'))
            ->assertOk()
            ->assertSee('data-open-replace', false)
            ->assertSee('data-replace-modal', false)
            ->assertSee('action="'.route('admin.panoramas.replace', $photo).'"', false)
            ->assertSee('data-replace-url="'.route('admin.panoramas.replace', ['panorama' => '__CODE__']).'"', false);
    }

    public function test_the_list_button_goes_back_to_the_list_with_its_filters(): void
    {
        $photo = $this->uploaded(2048);

        $this->actingAs($this->admin())
            ->post(route('admin.panoramas.replace', ['panorama' => $photo, 'status' => 'hidden', 'page' => 2]), ['photo' => PanoramaFixture::upload('p1.jpg')])
            ->assertRedirect(route('admin.panoramas.index', ['status' => 'hidden', 'page' => 2]))
            ->assertSessionHas('status', "{$photo->name} has its new photo (2048×1024). Its position, north and visibility were kept.");
    }

    public function test_a_photo_that_is_not_a_full_360_is_refused_and_the_old_one_stays(): void
    {
        $photo = $this->uploaded(2048);
        $image = $photo->image_path;

        $this->actingAs($this->admin())
            ->from(route('admin.panoramas.index'))
            ->post(route('admin.panoramas.replace', $photo), ['photo' => PanoramaFixture::upload('p1.jpg', 3000, 1000)])
            ->assertRedirect(route('admin.panoramas.index'))
            ->assertSessionHasErrors('photo', errorBag: 'replace');

        $this->assertSame($image, $photo->refresh()->image_path);
        $this->assertTrue(Storage::disk(Panorama::DISK)->exists($image));
    }

    public function test_only_admins_can_replace_a_photo(): void
    {
        $photo = $this->uploaded(2048);

        $this->actingAs(User::factory()->create())
            ->post(route('admin.panoramas.replace', $photo), ['photo' => PanoramaFixture::upload('p1.jpg')])
            ->assertForbidden();
    }

    public function test_import_with_replace_gives_existing_codes_their_new_photo_and_adds_the_rest(): void
    {
        $existing = Panorama::factory()->withNorth(45)->create(['code' => 'pn3', 'name' => 'Gate', 'latitude' => 8.5413, 'longitude' => 124.7481]);
        $folder = storage_path('framework/testing/replace-'.uniqid());
        File::ensureDirectoryExists($folder);
        $this->beforeApplicationDestroyed(fn () => File::deleteDirectory($folder));
        PanoramaFixture::file($folder, 'p3.JPG', 4400, 2200);
        PanoramaFixture::file($folder, 'p4.JPG');

        $this->artisan('panoramas:import', ['directory' => $folder, '--replace' => true])
            ->expectsOutput('Added: pn4.')
            ->expectsOutput('Replaced: pn3.')
            ->assertSuccessful();

        $existing->refresh();
        $this->assertSame(['Gate', 8.5413, 124.7481, 45.0], [$existing->name, $existing->latitude, $existing->longitude, $existing->north_offset]);
        $this->assertSame([4400, 2200], $this->copySize($existing->hd_path));
    }

    public function test_rebuilding_makes_the_copies_again_from_the_kept_original_and_is_safe_to_run_twice(): void
    {
        $photo = $this->uploaded(4400);
        $photo->update(['copies_version' => 0, 'north_offset' => 10, 'is_visible' => true]);
        $before = $photo->only(['image_path', 'hd_path', 'phone_path', 'thumb_path']);

        $this->artisan('panoramas:rebuild-copies')
            ->expectsOutputToContain("[1/1] {$photo->code}: rebuilt from its original")
            ->expectsOutput('Rebuilt: 1. Already up to date: 0. Skipped: 0.')
            ->assertSuccessful();

        $photo->refresh();
        $this->assertSame([4400, 2200], $this->copySize($photo->hd_path));
        $this->assertSame(PanoramaImages::COPIES_VERSION, $photo->copies_version);
        $this->assertSame([10.0, true], [$photo->north_offset, $photo->is_visible]);
        $this->assertSame([], array_intersect(array_values($before), Storage::disk(Panorama::DISK)->allFiles()));
        $this->assertTrue(Storage::disk(PanoramaImages::ORIGINALS_DISK)->exists($photo->original_path));

        $files = Storage::disk(Panorama::DISK)->allFiles();
        $this->artisan('panoramas:rebuild-copies')
            ->expectsOutput('Every photo is up to date (1). Nothing to do.')
            ->assertSuccessful();
        $this->assertSame($files, Storage::disk(Panorama::DISK)->allFiles());
    }

    public function test_a_photo_added_before_originals_were_kept_is_rebuilt_from_its_own_copy_once(): void
    {
        Storage::disk(Panorama::DISK)->put('panoramas/pn7-old.jpg', PanoramaFixture::jpeg(4096, 2048, gps: null));
        $photo = Panorama::factory()->create(['code' => 'pn7', 'image_path' => 'panoramas/pn7-old.jpg', 'phone_path' => null]);

        $this->artisan('panoramas:rebuild-copies')
            ->expectsOutput('[1/1] pn7: rebuilt from its own copy (no HD).')
            ->expectsOutputToContain('panoramas:import <folder> --replace')
            ->assertSuccessful();

        $photo->refresh();
        $this->assertSame([4096, 2048], $this->copySize($photo->image_path));
        $this->assertSame([2048, 1024], $this->copySize($photo->phone_path));
        $this->assertNull($photo->hd_path);
        $this->assertFalse(Storage::disk(Panorama::DISK)->exists('panoramas/pn7-old.jpg'));

        // Sharpening the same pixels again would add up, so it is done once.
        $this->artisan('panoramas:rebuild-copies')->expectsOutput('Every photo is up to date (1). Nothing to do.')->assertSuccessful();
    }

    public function test_a_photo_whose_files_are_gone_is_reported_and_the_rest_are_rebuilt(): void
    {
        Panorama::factory()->create(['code' => 'pn8', 'image_path' => 'panoramas/missing.jpg']);
        Storage::disk(Panorama::DISK)->put('panoramas/pn9-old.jpg', PanoramaFixture::jpeg(2048, 1024, gps: null));
        Panorama::factory()->create(['code' => 'pn9', 'image_path' => 'panoramas/pn9-old.jpg']);

        $this->artisan('panoramas:rebuild-copies')
            ->expectsOutput('[1/2] pn8: skipped, its photo file panoramas/missing.jpg is missing.')
            ->expectsOutput('Rebuilt: 1. Already up to date: 0. Skipped: 1.')
            ->assertSuccessful();
    }
}
