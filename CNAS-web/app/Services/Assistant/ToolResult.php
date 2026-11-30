<?php

namespace App\Services\Assistant;

/**
 * What one tool found for the signed-in user.
 *
 * - `facts`: plain text from our own data that the model turns into a short reply (step 2). Null with a fixed reply.
 * - `fixedReply`: our own wording, sent as is with no second model call: refusals, the official alert (never
 *   rewritten), a concern draft, "nothing found".
 * - `actions`: buttons under the reply, e.g. ['type' => 'route', 'label' => 'Show route', 'room' => 'r5', 'name' => 'NEE 201'],
 *   ['type' => 'call', 'label' => 'Campus security', 'tel' => '+63…'], ['type' => 'page', 'label' => 'Help & contact', 'page' => 'help'].
 * - `cards`: blocks shown as they are: ['type' => 'alert', 'alert' => AlertResource], ['type' => 'contacts', 'contacts' => […]],
 *   ['type' => 'class', 'class' => […]], ['type' => 'concern_draft', 'draft' => […]].
 */
final readonly class ToolResult
{
    /**
     * @param  list<array<string, mixed>>  $actions
     * @param  list<array<string, mixed>>  $cards
     */
    public function __construct(
        public ?string $facts = null,
        public ?string $fixedReply = null,
        public array $actions = [],
        public array $cards = [],
    ) {}

    /**
     * @param  list<array<string, mixed>>  $actions
     * @param  list<array<string, mixed>>  $cards
     */
    public static function fixed(string $reply, array $actions = [], array $cards = []): self
    {
        return new self(fixedReply: $reply, actions: $actions, cards: $cards);
    }
}
