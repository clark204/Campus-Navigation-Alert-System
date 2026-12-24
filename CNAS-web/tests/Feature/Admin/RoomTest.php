<?php

namespace Tests\Feature\Admin;

use App\Enums\UserRole;
use App\Models\Building;
use App\Models\Room;
use App\Models\Stair;
use App\Models\User;
use Database\Seeders\CampusMapSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Admin "Rooms": every room under its building, and an edit page where only the name changes.
 */
class RoomTest extends TestCase
{
    use RefreshDatabase;

    private Room $room;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('public');
        $this->seed(CampusMapSeeder::class);
        $this->room = Room::query()->where('code', 'r0')->firstOrFail();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_only_admins_can_open_the_rooms(): void
    {
        $this->get(route('admin.rooms.index'))->assertRedirect(route('login'));

        $student = User::factory()->create(['role' => UserRole::Student]);
        $this->actingAs($student)->get(route('admin.rooms.index'))->assertForbidden();
        $this->actingAs($student)->get(route('admin.rooms.edit', $this->room))->assertForbidden();
        $this->actingAs($student)->put(route('admin.rooms.update', $this->room), ['name' => 'Hacked'])->assertForbidden();
    }

    public function test_the_list_shows_each_room_with_its_building_floor_and_type(): void
    {
        $this->actingAs($this->admin())->get(route('admin.rooms.index'))
            ->assertOk()
            ->assertSee($this->room->name)
            ->assertSee($this->room->building->name)
            ->assertSee($this->room->type->label().', 1st floor')
            ->assertSee(route('admin.rooms.edit', $this->room));
    }

    public function test_rooms_stand_under_their_building_from_the_ground_floor_up(): void
    {
        $this->actingAs($this->admin())->get(route('admin.rooms.index'))
            ->assertSeeInOrder(['data-group="b1"', '>NEE Building<', '<b title="NEE 101"', '<b title="NEE 104"', '<b title="NEE 201"', '<b title="NEE 304"', 'data-group="b2"', '<b title="ComLab 1"'], false);
    }

    public function test_save_and_edit_next_goes_down_the_list_and_ends_at_its_last_room(): void
    {
        $edit = fn (string $code) => $this->actingAs($this->admin())->get(route('admin.rooms.edit', $code))->assertOk();
        // The last room of the ground floor, then the first one upstairs.
        $edit('r28')->assertSee('Save and edit next: NEE 201')->assertSee(route('admin.rooms.update', ['r28', 'next' => 'r17']));

        $this->put(route('admin.rooms.update', ['r28', 'next' => 'r17']), ['name' => 'NEE Comfort Room'])
            ->assertRedirect(route('admin.rooms.edit', 'r17'))
            ->assertSessionHas('status', 'NEE Comfort Room was saved.');

        $edit('r15')->assertDontSee('Save and edit next');
        $this->put(route('admin.rooms.update', ['r15', 'next' => 'r99']), ['name' => 'CR'])->assertRedirect(route('admin.rooms.index').'#place-r15');
    }

    public function test_an_empty_map_sends_the_admin_to_map_data(): void
    {
        Room::query()->delete();
        Stair::query()->delete();

        $this->actingAs($this->admin())->get(route('admin.rooms.index'))
            ->assertOk()
            ->assertSee('No rooms on the map yet.')
            ->assertDontSee('data-buildings', false);
    }

    public function test_the_list_shows_names_as_text(): void
    {
        $this->room->update(['name' => '"><script>alert(1)</script>']);

        $this->actingAs($this->admin())->get(route('admin.rooms.index'))->assertDontSee('<script>alert(1)</script>', false);
    }

    public function test_the_edit_page_shows_the_place_and_lets_only_the_name_change(): void
    {
        $this->actingAs($this->admin())->get(route('admin.rooms.edit', $this->room))
            ->assertOk()
            ->assertSee('data-editing="r0"', false)
            ->assertSee('1st floor, '.$this->room->building->name)
            ->assertSee('value="'.$this->room->name.'"', false)
            ->assertDontSee('name="code"', false)
            ->assertDontSee('name="floor"', false);
    }

    public function test_saving_changes_the_name_only(): void
    {
        $floor = $this->room->floor;
        $this->actingAs($this->admin())
            ->put(route('admin.rooms.update', $this->room), ['name' => 'ComLab 1 (Ground)', 'floor' => 4, 'type' => 'office', 'building_id' => 1])
            // Back to its row, which the page also shows on the map.
            ->assertRedirect(route('admin.rooms.index').'#place-r0')
            ->assertSessionHas('status', 'ComLab 1 (Ground) was saved.');

        $this->room->refresh();
        $this->assertSame('ComLab 1 (Ground)', $this->room->name);
        $this->assertSame($floor, $this->room->floor);
    }

    public function test_the_name_is_required_and_has_a_length_limit(): void
    {
        $this->actingAs($this->admin())
            ->put(route('admin.rooms.update', $this->room), ['name' => ''])
            ->assertSessionHasErrors(['name' => 'Enter the name students see.']);

        $this->actingAs($this->admin())
            ->put(route('admin.rooms.update', $this->room), ['name' => str_repeat('r', 101)])
            ->assertSessionHasErrors(['name']);

        $this->assertNotSame('', $this->room->refresh()->name);
    }

    public function test_the_list_holds_every_room_for_the_browser_to_search(): void
    {
        $response = $this->actingAs($this->admin())->get(route('admin.rooms.index'))
            ->assertOk()
            ->assertViewHas('buildings', fn (Collection $buildings) => $buildings->flatten()->count() === Room::count())
            ->assertSee('data-search="'.strtolower($this->room->name.' '.$this->room->code.' '.$this->room->building->name.' '.$this->room->type->label()).' 1st floor"', false);

        // The top bar's site-wide search has a q field; the list itself must not.
        $this->assertStringNotContainsString('name="q"', Str::between($response->getContent(), '<main', '</main>'));
    }
}
