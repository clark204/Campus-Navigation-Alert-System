<?php

namespace App\Services\Assistant;

/**
 * One answer from the AI gateway: the text and what it cost (the gateway's own figures).
 */
final readonly class AiReply
{
    public function __construct(
        public string $text,
        public ?string $model,
        public int $promptTokens,
        public int $completionTokens,
        public int $totalTokens,
        public float $estimatedCost,
    ) {}
}
