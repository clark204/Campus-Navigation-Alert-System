<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The sidebar of the portal and the admin console (partials/app-sidebar): the pages each role gets, in order, and the
 * one that is marked as open.
 */
class SidebarTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{UserRole, string, list<string>, string}> */
    public static function pages(): array
    {
        return [
            'student' => [UserRole::Student, 'student.help', ['Home', 'My schedule', 'Campus map', 'Saved places', 'Settings', 'Help & contact'], 'Help & contact'],
            'faculty, on a page inside My classes' => [UserRole::Faculty, 'faculty.classes.create', ['Home', 'My classes', 'Campus map', 'Saved places', 'Settings', 'Help & contact'], 'My classes'],
            'staff don\'t teach' => [UserRole::Staff, 'faculty.saved', ['Home', 'Campus map', 'Saved places', 'Settings', 'Help & contact'], 'Saved places'],
            'admin' => [UserRole::Admin, 'admin.settings', ['Overview', 'Emergency alerts', 'Map data', 'Buildings', 'Rooms', '360° photos', 'Concerns', 'Accounts', 'Campus map', 'Settings'], 'Settings'],
        ];
    }

    /** @param  list<string>  $labels */
    #[DataProvider('pages')]
    public function test_each_role_gets_its_pages_and_the_open_one_is_marked(UserRole $role, string $route, array $labels, string $open): void
    {
        $html = $this->actingAs(User::factory()->create(['role' => $role]))->get(route($route))->assertOk()->getContent();

        preg_match_all('~<a ([^>]*class="sidebar-link">.*?)</a>~s', $html, $links);
        $label = fn (string $link): string => preg_match('~sidebar-label">(.*?)<~', $link, $match) ? html_entity_decode($match[1]) : '';

        $this->assertSame($labels, array_map($label, $links[1]));
        $this->assertSame([$open], array_values(array_map($label, array_filter($links[1], fn (string $link): bool => str_contains($link, 'aria-current="page"')))));
    }
}
