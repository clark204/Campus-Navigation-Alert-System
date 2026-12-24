<?php

namespace Tests\Feature\Admin;

use App\Enums\BuildingType;
use App\Enums\UserRole;
use App\Models\Building;
use App\Models\Room;
use App\Models\Stair;
use App\Models\User;
use Database\Seeders\CampusMapSeeder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection as SupportCollection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * Admin "Buildings": the list of real places, and the edit page where only the name and landmark name change.
 */
class BuildingTest extends TestCase
{
    use RefreshDatabase;

    private Building $library;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('public');
        $this->seed(CampusMapSeeder::class);
        $this->library = Building::firstWhere('code', 'b8');
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_only_admins_can_open_the_buildings(): void
    {
        $this->get(route('admin.buildings.index'))->assertRedirect(route('login'));

        $student = User::factory()->create(['role' => UserRole::Student]);
        $this->actingAs($student)->get(route('admin.buildings.index'))->assertForbidden();
        $this->actingAs($student)->get(route('admin.buildings.edit', $this->library))->assertForbidden();
        $this->actingAs($student)->put(route('admin.buildings.update', $this->library), ['name' => 'Hacked'])->assertForbidden();
    }

    public function test_the_edit_page_lets_only_the_name_and_landmark_be_changed(): void
    {
        $this->actingAs($this->admin())->get(route('admin.buildings.edit', $this->library))
            ->assertOk()
            ->assertSee('value="Library Building"', false)
            ->assertSee('value="the Library"', false)
            ->assertSee('name="landmark_name"', false)
            ->assertSee('data-editing="b8"', false)
            ->assertSee('<p>3 floors</p>', false)
            ->assertSee('“Turn left near <mark data-spoken>the Library</mark>.”', false)
            ->assertDontSee('name="code"', false)
            ->assertDontSee('name="floors"', false);
    }

    public function test_the_edit_page_counts_the_rooms_of_a_building(): void
    {
        $this->actingAs($this->admin())->get(route('admin.buildings.edit', Building::firstWhere('code', 'b2')))
            ->assertOk()
            ->assertSee('9 rooms</p>', false);
    }

    public function test_an_evacuation_area_has_no_direction_name_because_directions_never_say_it(): void
    {
        $area = Building::firstWhere('type', BuildingType::Evacuation);
        $area->update(['landmark_name' => 'the Field']);

        $this->actingAs($this->admin())->get(route('admin.buildings.edit', $area))
            ->assertOk()
            ->assertSee('Directions don’t say the name of an evacuation area.')
            ->assertDontSee('name="landmark_name"', false);
        $this->get(route('admin.buildings.index'))->assertSee('Not said in directions');

        // Saving its name leaves the rest as it is.
        $this->put(route('admin.buildings.update', $area), ['name' => 'Open Field'])->assertSessionHasNoErrors();
        $this->assertSame(['Open Field', 'the Field'], [$area->refresh()->name, $area->landmark_name]);
    }

    public function test_what_was_typed_stays_after_an_error(): void
    {
        $long = str_repeat('c', Building::LANDMARK_MAX + 1);

        $this->actingAs($this->admin())->followingRedirects()
            ->from(route('admin.buildings.edit', $this->library))
            ->put(route('admin.buildings.update', $this->library), ['name' => 'Learning Commons', 'landmark_name' => $long])
            ->assertSee('value="Learning Commons"', false)
            ->assertSee("<mark data-spoken>{$long}</mark>", false)
            ->assertSee('Keep the name in directions to 40 characters or fewer.');
    }

    public function test_saving_changes_the_name_and_landmark_name_only(): void
    {
        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $this->library), [
                'name' => 'Main Library', 'landmark_name' => 'the Main Library', 'floors' => 9, 'type' => 'facility',
            ])
            // Back to its row, which the page also shows on the map.
            ->assertRedirect(route('admin.buildings.index').'#place-b8')
            ->assertSessionHas('status', 'Main Library was saved.');

        $this->library->refresh();
        $this->assertSame(['Main Library', 'the Main Library'], [$this->library->name, $this->library->landmark_name]);
        $this->assertSame([3, 'building'], [$this->library->floors, $this->library->type->value]);
    }

    public function test_save_and_edit_next_goes_down_the_list_and_ends_at_its_last_place(): void
    {
        $edit = fn (string $code) => $this->actingAs($this->admin())->get(route('admin.buildings.edit', $code))->assertOk();
        $edit('b8')->assertSee('Save and edit next: NEE Building')->assertSee(route('admin.buildings.update', ['b8', 'next' => 'b1']));

        // The next one is the one that was next before the new name moved this one.
        $this->put(route('admin.buildings.update', ['b8', 'next' => 'b1']), ['name' => 'Zone Library', 'landmark_name' => 'the Library'])
            ->assertRedirect(route('admin.buildings.edit', 'b1'))
            ->assertSessionHas('status', 'Zone Library was saved.');

        $last = $this->get(route('admin.buildings.index'))->viewData('buildings')->last();
        $edit($last->code)->assertDontSee('Save and edit next');
    }

    #[TestWith(['b0'])]
    #[TestWith(['b99'])]
    #[TestWith([['b1']])]
    public function test_saving_with_an_unknown_next_place_goes_back_to_the_list_or_a_real_place(string|array $next): void
    {
        $response = $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', ['b8', 'next' => $next]), ['name' => 'Library Building', 'landmark_name' => 'the Library']);

        $response->assertRedirect(is_array($next) ? route('admin.buildings.edit', 'b1') : route('admin.buildings.index').'#place-b8');
    }

    public function test_the_edit_page_knows_the_names_of_the_other_places_to_warn_about_the_same_one(): void
    {
        $area = Building::firstWhere('type', BuildingType::Evacuation);
        $area->update(['landmark_name' => 'the Field']);

        $this->actingAs($this->admin())->get(route('admin.buildings.edit', $this->library))
            ->assertViewHas('others', fn (SupportCollection $others) => $others->count() === 15
                && $others->contains(['name' => 'Registrar', 'spoken' => 'the Registrar'])
                // Directions never say an evacuation area, so its name can't be mistaken there.
                && $others->contains(['name' => $area->name, 'spoken' => null])
                && $others->doesntContain('name', 'Library Building'));

        // The same name can still be saved.
        $this->put(route('admin.buildings.update', $this->library), ['name' => 'Registrar', 'landmark_name' => 'the Registrar'])->assertSessionHasNoErrors();
    }

    public function test_the_landmark_name_can_be_cleared(): void
    {
        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $this->library), ['name' => 'Library Building', 'landmark_name' => ''])
            ->assertSessionHasNoErrors();

        $this->assertNull($this->library->refresh()->landmark_name);
    }

    public function test_the_name_is_required_and_has_length_limits(): void
    {
        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $this->library), ['name' => '', 'landmark_name' => 'the Library'])
            ->assertSessionHasErrors(['name' => 'Enter the name students see.']);

        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $this->library), ['name' => str_repeat('a', 101)])
            ->assertSessionHasErrors(['name']);

        $this->actingAs($this->admin())
            ->put(route('admin.buildings.update', $this->library), ['name' => 'Library', 'landmark_name' => str_repeat('b', 61)])
            ->assertSessionHasErrors(['landmark_name']);

        $this->assertSame('Library Building', $this->library->refresh()->name);
    }

    public function test_the_campus_outline_has_no_edit_page(): void
    {
        $campus = Building::firstWhere('code', 'b0');

        $this->actingAs($this->admin())->get(route('admin.buildings.edit', $campus))->assertNotFound();
        $this->actingAs($this->admin())->put(route('admin.buildings.update', $campus), ['name' => 'Renamed'])->assertNotFound();
    }

    public function test_the_list_holds_every_real_place_for_the_browser_to_search(): void
    {
        $this->actingAs($this->admin())->get(route('admin.buildings.index'))
            ->assertOk()
            ->assertViewHas('buildings', fn (Collection $buildings) => $buildings->count() === 16)
            ->assertSee('data-map-url="'.route('api.map').'"', false)
            // Each row carries what the search matches: name, code, direction name and type.
            ->assertSee('data-search="library building b8 the library building"', false)
            ->assertSee(route('admin.buildings.edit', $this->library))
            // The campus outline is not a place.
            ->assertDontSee(route('admin.buildings.edit', Building::firstWhere('code', 'b0')));
    }

    public function test_the_names_people_know_come_before_the_numbered_buildings(): void
    {
        Building::firstWhere('code', 'b8')->update(['name' => 'building 100']);

        $this->actingAs($this->admin())->get(route('admin.buildings.index'))
            ->assertSeeInOrder(['>Buildings<', '<b title="NEE Building"', '<b title="Registrar"', '<b title="Building 01"', '<b title="Building 02"', '<b title="Building 10"', '<b title="building 100"', 'Other places', '<b title="Court"'], false);
    }

    public function test_the_list_shows_names_as_text(): void
    {
        $this->library->update(['name' => '<i>Library</i>', 'landmark_name' => '"><script>alert(1)</script>']);

        $this->actingAs($this->admin())->get(route('admin.buildings.index'))
            ->assertDontSee('<i>Library</i>', false)
            ->assertDontSee('<script>alert(1)</script>', false);
    }

    public function test_an_empty_map_sends_the_admin_to_map_data(): void
    {
        Room::query()->delete();
        Stair::query()->delete();
        Building::query()->where('type', '!=', BuildingType::Campus)->delete();

        $this->actingAs($this->admin())->get(route('admin.buildings.index'))
            ->assertOk()
            ->assertSee('No buildings on the map yet.')
            ->assertDontSee('data-buildings', false);
    }

    public function test_the_list_has_no_server_search_or_page_links(): void
    {
        $response = $this->actingAs($this->admin())->get(route('admin.buildings.index', ['q' => 'library']))
            ->assertOk()
            ->assertViewHas('buildings', fn (Collection $buildings) => $buildings->count() === 16)
            ->assertDontSee('Clear', false);

        // The top bar's site-wide search has a q field; the list itself must not.
        $this->assertStringNotContainsString('name="q"', Str::between($response->getContent(), '<main', '</main>'));
    }
}
