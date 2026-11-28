<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\PushTokenController;
use App\Models\DevicePushToken;
use App\Models\User;
use App\Providers\AppServiceProvider;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * The mobile app's push token: POST/DELETE /api/push-tokens and unlinking on /api/logout.
 */
class DevicePushTokenTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'ExponentPushToken[abcDEF123_-xyz]';

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return ['expo_token' => self::TOKEN, 'platform' => 'android', 'device_name' => 'Samsung Galaxy A15', ...$overrides];
    }

    public function test_a_guest_phone_is_saved_anonymously(): void
    {
        $this->freezeSecond();

        $this->postJson(route('api.push-tokens.store'), $this->payload())
            ->assertOk()
            ->assertExactJson(['subscribed' => true, 'linked' => false]);

        $token = DevicePushToken::sole();
        $this->assertSame(self::TOKEN, $token->expo_token);
        $this->assertNull($token->user_id);
        $this->assertSame('android', $token->platform);
        $this->assertSame('Samsung Galaxy A15', $token->device_name);
        $this->assertEquals(now(), $token->last_seen_at);
    }

    public function test_a_signed_in_phone_is_linked_to_the_account(): void
    {
        $student = User::factory()->create();

        $this->withToken($student->createToken('Pixel')->plainTextToken)
            ->postJson(route('api.push-tokens.store'), $this->payload())
            ->assertExactJson(['subscribed' => true, 'linked' => true]);

        $this->assertTrue(DevicePushToken::sole()->user->is($student));
    }

    public function test_sending_it_again_refreshes_the_same_row(): void
    {
        $this->postJson(route('api.push-tokens.store'), $this->payload())->assertOk();
        $this->travel(2)->days();

        $this->postJson(route('api.push-tokens.store'), $this->payload(['device_name' => 'Pixel 8']))->assertOk();

        $token = DevicePushToken::sole();
        $this->assertSame('Pixel 8', $token->device_name);
        $this->assertTrue($token->last_seen_at->isToday());
    }

    public function test_a_guest_call_never_unlinks_a_phone_from_its_account(): void
    {
        $student = User::factory()->create();
        $this->withToken($student->createToken('Pixel')->plainTextToken)->postJson(route('api.push-tokens.store'), $this->payload());
        $this->app['auth']->forgetGuards();

        // The answer a new guest phone gets: it doesn't show that this token belongs to an account.
        $this->withoutToken()->postJson(route('api.push-tokens.store'), $this->payload())
            ->assertExactJson(['subscribed' => true, 'linked' => false]);
        // An invalid bearer token counts as a guest too.
        $this->withToken('1|not-a-real-token')->postJson(route('api.push-tokens.store'), $this->payload())->assertOk();

        $this->assertTrue(DevicePushToken::sole()->user->is($student));
    }

    #[TestWith(['not-a-token'])]
    #[TestWith(['ExponentPushToken[]'])]
    #[TestWith(['https://fcm.googleapis.com/fcm/send/abc'])]
    public function test_only_expo_push_tokens_are_accepted(string $value): void
    {
        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => $value]))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('expo_token');

        $this->assertDatabaseEmpty('device_push_tokens');
    }

    public function test_the_newer_expo_token_format_is_accepted(): void
    {
        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExpoPushToken[abc123]']))->assertOk();

        $this->assertDatabaseCount('device_push_tokens', 1);
    }

    public function test_the_platform_must_be_android_or_ios(): void
    {
        $this->postJson(route('api.push-tokens.store'), $this->payload(['platform' => 'windows']))
            ->assertJsonValidationErrors('platform');
    }

    public function test_turning_alerts_off_deletes_the_token(): void
    {
        DevicePushToken::factory()->create(['expo_token' => self::TOKEN]);
        $other = DevicePushToken::factory()->create();

        $this->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => self::TOKEN])->assertNoContent();

        $this->assertSame([$other->id], DevicePushToken::pluck('id')->all());
    }

    public function test_signing_out_keeps_the_phone_subscribed_as_a_guest(): void
    {
        $student = User::factory()->create();
        $token = DevicePushToken::factory()->for($student)->create(['expo_token' => self::TOKEN]);
        $otherPhone = DevicePushToken::factory()->for($student)->create();

        $this->withToken($student->createToken('Pixel')->plainTextToken)->postJson(route('api.logout'), ['expo_token' => self::TOKEN])->assertNoContent();

        $this->assertNull($token->fresh()->user_id);
        // Only this phone: the student's other phone stays linked.
        $this->assertTrue($otherPhone->fresh()->user->is($student));
    }

    public function test_signing_out_never_unlinks_another_account_s_phone(): void
    {
        $owner = User::factory()->create();
        $token = DevicePushToken::factory()->for($owner)->create(['expo_token' => self::TOKEN]);
        $student = User::factory()->create();

        $this->withToken($student->createToken('Pixel')->plainTextToken)->postJson(route('api.logout'), ['expo_token' => self::TOKEN])->assertNoContent();

        $this->assertTrue($token->fresh()->user->is($owner));
    }

    public function test_push_token_calls_are_rate_limited_per_token(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->postJson(route('api.push-tokens.store'), $this->payload())->assertOk();
        }

        $this->postJson(route('api.push-tokens.store'), $this->payload())->assertTooManyRequests();
        // Another phone on the same network is not affected.
        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[other]']))->assertOk();
    }

    /**
     * Link self::TOKEN to $owner from an app session; returns that session's bearer token.
     */
    private function linkTo(User $owner): string
    {
        $bearer = $owner->createToken('Pixel')->plainTextToken;
        $this->withToken($bearer)->postJson(route('api.push-tokens.store'), $this->payload())->assertJsonPath('linked', true);
        $this->app['auth']->forgetGuards();

        return $bearer;
    }

    public function test_another_account_cannot_take_over_a_linked_phone(): void
    {
        $owner = User::factory()->create();
        $this->linkTo($owner);
        $before = DevicePushToken::sole()->getAttributes();

        $this->travel(5)->minutes();
        $this->withToken(User::factory()->create()->createToken('Other')->plainTextToken)
            ->postJson(route('api.push-tokens.store'), $this->payload(['device_name' => 'Attacker phone']))
            ->assertOk()->assertExactJson(['subscribed' => true, 'linked' => true]);

        $this->assertSame($before, DevicePushToken::sole()->getAttributes());
    }

    public function test_a_guest_or_another_account_cannot_delete_a_linked_phone(): void
    {
        $this->linkTo(User::factory()->create());

        $this->withoutToken()->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => self::TOKEN])->assertNoContent();
        $this->withToken(User::factory()->create()->createToken('Other')->plainTextToken)
            ->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => self::TOKEN])->assertNoContent();

        $this->assertDatabaseCount('device_push_tokens', 1);
    }

    public function test_the_owner_can_refresh_and_turn_off_alerts(): void
    {
        $owner = User::factory()->create();
        $bearer = $this->linkTo($owner);

        $this->withToken($bearer)->postJson(route('api.push-tokens.store'), $this->payload(['device_name' => 'Pixel 9']))->assertJsonPath('linked', true);
        $this->assertSame('Pixel 9', DevicePushToken::sole()->device_name);

        $this->withToken($bearer)->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => self::TOKEN])->assertNoContent();
        $this->assertDatabaseEmpty('device_push_tokens');
    }

    public function test_signing_out_then_another_person_signs_in_on_the_same_phone(): void
    {
        $first = User::factory()->create();
        $bearer = $this->linkTo($first);

        $this->withToken($bearer)->postJson(route('api.logout'), ['expo_token' => self::TOKEN])->assertNoContent();
        $this->app['auth']->forgetGuards();
        $this->assertNull(DevicePushToken::sole()->user_id);

        $second = User::factory()->create();
        $this->linkTo($second);
        $this->assertTrue(DevicePushToken::sole()->user->is($second));
    }

    public function test_the_same_person_signing_in_again_after_a_reinstall_keeps_the_phone(): void
    {
        $owner = User::factory()->create();
        $this->linkTo($owner);

        // A reinstall forgets the old app session on the phone; signing in again makes a new one.
        $this->linkTo($owner);

        $token = DevicePushToken::sole();
        $this->assertTrue($token->user->is($owner));
        $this->assertSame($owner->tokens()->latest('id')->value('id'), $token->personal_access_token_id);
    }

    public function test_a_link_whose_app_session_ended_no_longer_protects_the_phone(): void
    {
        $this->linkTo(User::factory()->create());

        // Signed out offline (or a password change elsewhere): the server deletes that session later.
        DevicePushToken::sole()->accessToken->delete();
        $this->assertNull(DevicePushToken::sole()->personal_access_token_id);

        $next = User::factory()->create();
        $this->linkTo($next);
        $this->assertTrue(DevicePushToken::sole()->user->is($next));
    }

    public function test_a_link_whose_app_session_expired_no_longer_protects_the_phone(): void
    {
        $this->linkTo(User::factory()->create());
        $this->travel(31)->days();

        $this->withoutToken()->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => self::TOKEN])->assertNoContent();

        $this->assertDatabaseEmpty('device_push_tokens');
    }

    public function test_one_phone_gets_60_calls_an_hour(): void
    {
        for ($minute = 0; $minute < 6; $minute++) {
            for ($i = 0; $i < 10; $i++) {
                $this->postJson(route('api.push-tokens.store'), $this->payload())->assertOk();
            }
            $this->travel(1)->minutes();
        }

        $this->postJson(route('api.push-tokens.store'), $this->payload())->assertTooManyRequests();
    }

    public function test_one_ip_address_has_a_ceiling_per_minute(): void
    {
        for ($i = 0; $i < AppServiceProvider::PUSH_TOKENS_PER_IP_PER_MINUTE; $i++) {
            $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => "ExponentPushToken[phone{$i}]"]))->assertOk();
        }

        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[onemore]']))->assertTooManyRequests();
        // DELETE shares the limit.
        $this->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => 'ExponentPushToken[phone0]'])->assertTooManyRequests();
    }

    #[TestWith(['not-a-token'])]
    #[TestWith(['ExponentPushToken[]'])]
    public function test_turning_alerts_off_only_accepts_expo_push_tokens(string $value): void
    {
        DevicePushToken::factory()->create();

        $this->deleteJson(route('api.push-tokens.destroy'), ['expo_token' => $value])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('expo_token');

        $this->assertDatabaseCount('device_push_tokens', 1);
    }

    public function test_one_ip_address_can_add_only_so_many_new_guest_phones_a_day(): void
    {
        config(['cnas.push_tokens.guest_per_ip_per_day' => 3]);
        $student = User::factory()->create();

        foreach (['a', 'b', 'c'] as $phone) {
            $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => "ExponentPushToken[{$phone}]"]))->assertOk();
        }

        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[d]']))
            ->assertTooManyRequests()
            ->assertJsonPath('message', PushTokenController::GUEST_CAP_MESSAGE);
        $this->assertDatabaseCount('device_push_tokens', 3);

        // A phone already known keeps working, and a signed-in phone is always accepted.
        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[a]']))->assertOk();
        $this->withToken($student->createToken('phone')->plainTextToken)
            ->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[d]']))
            ->assertOk()->assertJsonPath('linked', true);

        // The next day the network can add new guest phones again.
        $this->travel(25)->hours();
        $this->app['auth']->forgetGuards();
        $this->postJson(route('api.push-tokens.store'), $this->payload(['expo_token' => 'ExponentPushToken[e]']))->assertOk();
    }

    public function test_guest_phones_unseen_for_60_days_are_pruned_and_linked_ones_kept(): void
    {
        $oldGuest = DevicePushToken::factory()->create(['last_seen_at' => now()->subDays(61)]);
        $recentGuest = DevicePushToken::factory()->create(['last_seen_at' => now()->subDays(59)]);
        $oldLinked = DevicePushToken::factory()->create(['last_seen_at' => now()->subDays(200), 'user_id' => User::factory()->create()->id]);

        $this->artisan('model:prune', ['--model' => [DevicePushToken::class]])->assertSuccessful();

        $this->assertModelMissing($oldGuest);
        $this->assertModelExists($recentGuest);
        $this->assertModelExists($oldLinked);
    }

    public function test_pruning_guest_phones_is_scheduled_daily(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->sole(fn ($event) => str_contains((string) $event->command, 'model:prune') && str_contains((string) $event->command, 'DevicePushToken'));

        $this->assertSame('0 0 * * *', $event->expression);
    }
}
