<?php

namespace Tests\Feature\Admin;

use App\Enums\UserRole;
use App\Models\Building;
use App\Models\Panorama;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Every paged list draws the site's own pages bar (resources/views/pagination/pages.blade.php): Previous and Next with
 * arrows, the current page filled in, greyed-out ends, and "Page 3 of 3" on small screens. Laravel's built-in view
 * (vendor/, never scanned by Tailwind) drew empty boxes.
 */
class PaginationTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_last_page_of_the_360_photos_has_arrows_the_current_page_and_a_greyed_out_next(): void
    {
        Building::factory()->campus()->create();
        Panorama::factory()->count(11)->create();
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->actingAs($admin)->get(route('admin.panoramas.index', ['page' => 3]))
            ->assertOk()
            ->assertSee('<nav aria-label="Pages"', false)
            ->assertSee('rel="prev"', false)
            ->assertSee('<path d="m15 6-6 6 6 6"/>', false)
            ->assertSee('<path d="m9 6 6 6-6 6"/>', false)
            ->assertSeeInOrder(['<span aria-current="page"', 'bg-primary text-white">3</span>'], false)
            ->assertSee('aria-disabled="true"><span class="hidden sm:inline">Next</span>', false)
            ->assertSee('Page 3 of 3')
            ->assertDontSee('Pagination Navigation');
    }

    public function test_a_list_that_fits_one_page_has_no_pages_bar(): void
    {
        Building::factory()->campus()->create();
        Panorama::factory()->count(2)->create();

        $this->actingAs(User::factory()->create(['role' => UserRole::Admin]))->get(route('admin.panoramas.index'))
            ->assertOk()
            ->assertDontSee('<nav aria-label="Pages"', false);
    }
}
