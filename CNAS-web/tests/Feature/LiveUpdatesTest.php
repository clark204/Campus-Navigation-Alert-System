<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Concern;
use App\Models\ConcernReply;
use App\Models\User;
use App\Notifications\ConcernReceived;
use App\Services\LiveUpdates;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Pages that update on their own (App\Services\LiveUpdates, resources/js/live-page.js): the version printed on the
 * bell, 304 while nothing changed, a new version when something the page shows changes, the same access rules as the
 * page, and polls that don't keep a session alive.
 */
class LiveUpdatesTest extends TestCase
{
    use RefreshDatabase;

    private function user(UserRole $role): User
    {
        return User::factory()->create(['role' => $role]);
    }

    /** The version a page or the bell was rendered with (data-live-version on the bell). */
    private function versionIn(TestResponse $response): string
    {
        $this->assertMatchesRegularExpression('/data-live-version="([0-9a-f]{20})"/', $response->getContent());
        preg_match('/data-live-version="([0-9a-f]{20})"/', $response->getContent(), $match);

        return $match[1];
    }

    private function poll(string $url, ?string $version = null): TestResponse
    {
        return $this->get($url, array_filter([LiveUpdates::HEADER => '1', 'If-None-Match' => $version ? "\"{$version}\"" : null]));
    }

    public function test_a_page_that_isnt_live_polls_the_bell(): void
    {
        $student = $this->user(UserRole::Student);

        $page = $this->actingAs($student)->get(route('student.dashboard'))->assertOk();
        $page->assertSee('data-live-url="'.route('notifications.live').'"', false);

        $this->poll(route('notifications.live'), $this->versionIn($page))->assertStatus(304)->assertContent('');
    }

    public function test_the_bell_changes_with_a_new_notification_and_when_one_is_read(): void
    {
        $admin = $this->user(UserRole::Admin);
        $this->actingAs($admin);
        $version = $this->versionIn($this->get(route('notifications.live')));

        $admin->notify(new ConcernReceived(Concern::factory()->create(['message' => 'The library lift is broken.'])));
        $changed = $this->poll(route('notifications.live'), $version)->assertOk()->assertSee('The library lift is broken.');
        $this->assertNotSame($version, $newVersion = $this->versionIn($changed));

        $this->travel(1)->minute();
        $admin->unreadNotifications()->update(['read_at' => now()]);
        $this->assertNotSame($newVersion, $this->versionIn($this->poll(route('notifications.live'), $newVersion)->assertOk()));
    }

    public function test_the_bell_needs_a_signed_in_user(): void
    {
        $this->poll(route('notifications.live'))->assertRedirect(route('login'));
    }

    public function test_the_concerns_inbox_is_unchanged_until_a_concern_arrives(): void
    {
        $admin = $this->user(UserRole::Admin);
        Concern::factory()->create();
        $this->actingAs($admin);

        $version = $this->versionIn($this->get(route('admin.concerns.index')));
        $this->poll(route('admin.concerns.index'), $version)->assertStatus(304);

        $new = Concern::factory()->create(['message' => 'The second floor stairs are blocked.']);
        $this->poll(route('admin.concerns.index'), $version)
            ->assertOk()
            ->assertSee('data-live-key="'.$new->id.'"', false)
            ->assertSee('The second floor stairs are blocked.');
    }

    public function test_resolving_or_replying_changes_the_inbox_and_the_conversation(): void
    {
        $admin = $this->user(UserRole::Admin);
        $concern = Concern::factory()->create();
        $this->actingAs($admin);
        $list = $this->versionIn($this->get(route('admin.concerns.index')));
        $thread = $this->versionIn($this->get(route('admin.concerns.show', $concern)));

        $this->travel(1)->minute();
        ConcernReply::factory()->for($concern)->create(['message' => 'Another admin answered this.']);

        $this->poll(route('admin.concerns.show', $concern), $thread)->assertOk()->assertSee('Another admin answered this.');

        $this->travel(1)->minute();
        $concern->forceFill(['resolved_at' => now()])->save();
        $this->assertNotSame($list, $this->versionIn($this->poll(route('admin.concerns.index'), $list)->assertOk()));
    }

    public function test_admin_pages_refuse_polls_from_students(): void
    {
        $this->actingAs($this->user(UserRole::Student));

        $this->poll(route('admin.concerns.index'))->assertForbidden();
        $this->poll(route('admin.dashboard'))->assertForbidden();
        $this->poll(route('admin.accounts.index'))->assertForbidden();
    }

    public function test_help_and_contact_changes_only_for_the_users_own_messages(): void
    {
        $student = $this->user(UserRole::Student);
        $other = $this->user(UserRole::Student);
        $mine = Concern::factory()->for($student)->create(['email' => $student->email]);
        $theirs = Concern::factory()->for($other)->create(['email' => $other->email]);
        $this->actingAs($student);
        $version = $this->versionIn($this->get(route('student.help')));

        // Someone else's conversation is not news here (and never shown).
        ConcernReply::factory()->for($theirs)->create(['message' => 'A reply for someone else.']);
        $this->poll(route('student.help'), $version)->assertStatus(304);

        ConcernReply::factory()->for($mine)->create(['message' => 'We fixed it, thanks.']);
        $this->poll(route('student.help'), $version)
            ->assertOk()
            ->assertSee('We fixed it, thanks.')
            ->assertDontSee('A reply for someone else.');
    }

    public function test_the_dashboard_and_accounts_change_with_a_new_sign_up(): void
    {
        $this->actingAs($this->user(UserRole::Admin));
        // The first page load marks the admin "Active now" after it renders (TrackLastSeen), which is a change once.
        $this->get(route('admin.dashboard'));
        $dashboard = $this->versionIn($this->get(route('admin.dashboard')));
        $accounts = $this->versionIn($this->get(route('admin.accounts.index')));
        $this->poll(route('admin.dashboard'), $dashboard)->assertStatus(304);
        $this->poll(route('admin.accounts.index'), $accounts)->assertStatus(304);

        $new = User::factory()->create(['role' => UserRole::Student, 'first_name' => 'Liza']);

        $this->poll(route('admin.dashboard'), $dashboard)->assertOk()->assertSee('data-live-key="'.$new->id.'"', false);
        $this->poll(route('admin.accounts.index'), $accounts)->assertOk()->assertSee('data-live-key="'.$new->id.'"', false);
    }

    public function test_a_poll_never_renews_the_session_or_counts_as_activity(): void
    {
        $student = $this->user(UserRole::Student);
        $student->forceFill(['last_seen_at' => now()->subHour()])->saveQuietly();

        $poll = $this->actingAs($student)->poll(route('notifications.live'));
        $poll->assertOk();
        $this->assertNull(collect($poll->headers->getCookies())->first(fn ($cookie) => $cookie->getName() === config('session.cookie')));
        $this->assertTrue($student->fresh()->last_seen_at->lt(now()->subMinutes(30)));

        // A real request still does both.
        $page = $this->get(route('student.dashboard'));
        $this->assertNotNull(collect($page->headers->getCookies())->first(fn ($cookie) => $cookie->getName() === config('session.cookie')));
        $this->assertTrue($student->fresh()->last_seen_at->gt(now()->subMinute()));
    }

    public function test_polls_have_their_own_rate_limit(): void
    {
        $this->actingAs($this->user(UserRole::Student));

        for ($i = 0; $i < LiveUpdates::POLLS_PER_MINUTE; $i++) {
            $this->poll(route('notifications.live'))->assertOk();
        }
        $this->poll(route('notifications.live'))->assertStatus(429)->assertHeader('Retry-After');

        // Normal pages are not held up by it.
        $this->get(route('student.dashboard'))->assertOk();
    }
}
