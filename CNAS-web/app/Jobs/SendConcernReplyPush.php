<?php

namespace App\Jobs;

use App\Models\ConcernReply;
use App\Models\DevicePushToken;
use App\Services\ExpoPush;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * "The administrator replied to your message", pushed to the phones of the person who sent the concern
 * (ExpoPush::concernReplyMessage) when an admin replies. The bell and the email stay as they are; visitors without an
 * account get only the email.
 */
class SendConcernReplyPush implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /** @var list<int> */
    public array $backoff = [10, 30];

    public function __construct(public ConcernReply $reply) {}

    public function handle(ExpoPush $expo): void
    {
        $userId = $this->reply->concern?->user_id;
        $tokens = $userId === null ? [] : DevicePushToken::query()->where('user_id', $userId)->pluck('expo_token')->values()->all();

        if ($tokens !== []) {
            $expo->deliver($tokens, fn (string $to) => $expo->concernReplyMessage($to, $this->reply));
        }
    }
}
