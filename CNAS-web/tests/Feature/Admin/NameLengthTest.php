<?php

namespace Tests\Feature\Admin;

use App\Enums\UserRole;
use App\Models\Building;
use App\Models\Panorama;
use App\Models\Room;
use App\Models\User;
use Database\Seeders\CampusMapSeeder;
use Database\Seeders\CollegeSeeder;
use Database\Seeders\ProgramSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * Names fit one line: 60 characters for 360° photos, buildings and rooms, 40 for a building's landmark name and 50
 * for each part of a person's name (web and app alike). Names saved before the limits existed still show
 * (cut with "…", the full name in a tooltip) and can be shortened.
 */
class NameLengthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        $this->seed([CampusMapSeeder::class, CollegeSeeder::class, ProgramSeeder::class]);
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    private function photo(array $attributes = []): Panorama
    {
        return Panorama::factory()->withNorth()->create($attributes);
    }

    /**
     * @return array<string, mixed>
     */
    private function photoFields(Panorama $photo, string $name): array
    {
        return [
            'name' => $name,
            'floor' => $photo->floor,
            'latitude' => $photo->latitude,
            'longitude' => $photo->longitude,
            'north_offset' => $photo->north_offset,
            'is_visible' => '0',
        ];
    }

    public function test_a_photo_name_is_at_most_60_characters(): void
    {
        $photo = $this->photo();

        $this->actingAs($this->admin())
            ->put(route('admin.panoramas.update', $photo), $this->photoFields($photo, str_repeat('a', Panorama::NAME_MAX + 1)))
            ->assertSessionHasErrors(['name' => 'Keep the name to 60 characters or fewer.']);

        $this->actingAs($this->admin())
            ->put(route('admin.panoramas.update', $photo), $this->photoFields($photo, str_repeat('a', Panorama::NAME_MAX)))
            ->assertSessionHasNoErrors();
    }

    public function test_the_map_editors_save_all_checks_each_name_too(): void
    {
        $photo = $this->photo();

        $this->actingAs($this->admin())
            ->putJson(route('admin.panoramas.batch'), ['photos' => [[...$this->photoFields($photo, str_repeat('a', 61)), 'code' => $photo->code]]])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['photos.0.name' => 'Keep each name to 60 characters or fewer.']);
    }

    public function test_a_photo_saved_with_a_longer_name_still_lists_cut_short_and_can_be_shortened(): void
    {
        $long = str_repeat('Main walkway beside the library ', 4);
        $photo = $this->photo(['name' => $long]);

        $this->actingAs($this->admin())->get(route('admin.panoramas.index'))
            ->assertOk()
            ->assertSee('<p class="max-w-64 truncate font-semibold" title="'.e($long).'">', false);

        $this->actingAs($this->admin())
            ->put(route('admin.panoramas.update', $photo), $this->photoFields($photo, 'Main walkway beside the library'))
            ->assertSessionHasNoErrors();
        $this->assertSame('Main walkway beside the library', $photo->refresh()->name);
    }

    public function test_a_building_name_is_at_most_60_and_its_landmark_name_40_characters(): void
    {
        $library = Building::firstWhere('code', 'b8');

        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $library), ['name' => str_repeat('a', 61), 'landmark_name' => str_repeat('b', 41)])
            ->assertSessionHasErrors([
                'name' => 'Keep the name to 60 characters or fewer.',
                'landmark_name' => 'Keep the landmark name to 40 characters or fewer.',
            ]);

        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $library), ['name' => str_repeat('a', 60), 'landmark_name' => str_repeat('b', 40)])
            ->assertSessionHasNoErrors();
    }

    public function test_a_room_name_is_at_most_60_characters(): void
    {
        $room = Room::query()->where('code', 'r0')->firstOrFail();

        $this->actingAs($this->admin())
            ->put(route('admin.rooms.update', $room), ['name' => str_repeat('a', Room::NAME_MAX + 1)])
            ->assertSessionHasErrors(['name' => 'Keep the name to 60 characters or fewer.']);
    }

    public function test_the_edit_pages_show_a_live_counter_with_the_limit(): void
    {
        $library = Building::firstWhere('code', 'b8');

        $this->actingAs($this->admin())->get(route('admin.buildings.edit', $library))
            ->assertOk()
            ->assertSee('data-char-counter-for="name" data-max="60"', false)
            ->assertSee('data-char-counter-for="landmark_name" data-max="40"', false)
            ->assertSee('maxlength="60"', false);
    }

    #[TestWith(['first_name'])]
    #[TestWith(['middle_name'])]
    #[TestWith(['last_name'])]
    public function test_each_part_of_a_persons_name_is_at_most_50_characters_on_the_web_and_in_the_app(string $field): void
    {
        $account = [
            'role' => 'faculty', 'first_name' => 'Maria', 'middle_name' => '', 'last_name' => 'Santos',
            'email' => 'maria.santos@tcc.edu.ph', 'school_id' => '', 'program_code' => 'BSIT', 'password' => 'temporary12',
            $field => str_repeat('a', User::NAME_MAX + 1),
        ];
        $label = str_replace('_', ' ', $field);
        $message = "Keep the {$label} to 50 characters or fewer.";
        $admin = $this->admin();

        $this->actingAs($admin)->post(route('admin.accounts.store'), $account)
            ->assertSessionHasErrors([$field => $message]);

        Sanctum::actingAs($admin);
        $this->postJson(route('api.admin.accounts.store'), $account)
            ->assertUnprocessable()
            ->assertJsonValidationErrors([$field => $message]);

        $this->assertSame(1, User::count());
    }
}
