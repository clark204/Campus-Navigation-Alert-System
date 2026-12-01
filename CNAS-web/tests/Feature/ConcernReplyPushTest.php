<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Jobs\SendConcernReplyPush;
use App\Models\Concern;
use App\Models\DevicePushToken;
use App\Models\User;
use App\Services\ConcernInbox;
use App\Services\ExpoPush;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/**
 * "The administrator replied to your message" on the sender's phone (SendConcernReplyPush), next to the bell and email.
 */
class ConcernReplyPushTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_reply_is_pushed_to_an_account_holder_but_not_to_a_visitor(): void
    {
        Queue::fake([SendConcernReplyPush::class]);
        Mail::fake();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $student = User::factory()->create(['role' => UserRole::Student]);
        $theirs = Concern::factory()->for($student)->create(['email' => $student->email]);
        $visitors = Concern::factory()->create(['user_id' => null, 'email' => 'guest@example.com']);

        app(ConcernInbox::class)->reply($theirs, $admin, 'We fixed the map.', true);
        app(ConcernInbox::class)->reply($visitors, $admin, 'Thanks for writing.', true);

        Queue::assertPushed(SendConcernReplyPush::class, 1);
        Queue::assertPushed(SendConcernReplyPush::class, fn (SendConcernReplyPush $job) => $job->reply->concern->is($theirs));
    }

    public function test_only_the_senders_phones_get_it_on_the_messages_channel_opening_help(): void
    {
        Http::fake([ExpoPush::SEND_URL => fn (Request $request) => Http::response(['data' => array_map(fn () => ['status' => 'ok', 'id' => 'ticket'], $request->data())])]);
        Mail::fake();
        // Also holds back the receipts check that deliver() queues, so only the send is recorded.
        Queue::fake();
        $student = User::factory()->create(['role' => UserRole::Student]);
        DevicePushToken::factory()->create(['user_id' => $student->id, 'expo_token' => 'ExponentPushToken[ana]']);
        DevicePushToken::factory()->create(['expo_token' => 'ExponentPushToken[someone-else]']);
        $concern = Concern::factory()->for($student)->create(['email' => $student->email]);
        app(ConcernInbox::class)->reply($concern, User::factory()->create(['role' => UserRole::Admin]), 'We fixed the map.', false);
        $reply = $concern->replies()->firstOrFail();

        (new SendConcernReplyPush($reply))->handle(app(ExpoPush::class));

        $sent = Http::recorded()->flatMap(fn (array $pair) => $pair[0]->data())->values();
        $this->assertSame(['ExponentPushToken[ana]'], $sent->pluck('to')->all());
        $this->assertSame('The administrator replied to your message', $sent[0]['title']);
        $this->assertSame('We fixed the map.', $sent[0]['body']);
        $this->assertSame(ExpoPush::CHANNEL_MESSAGES, $sent[0]['channelId']);
        $this->assertSame(['screen' => 'help', 'concern_id' => $concern->id], $sent[0]['data']);
    }
}
