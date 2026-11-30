<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Prunable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One "Ask TCC NAV" question: the role, what the assistant did (`intent`), the gateway's token counts and estimated
 * cost (both calls added up), success or an error code, and how long it took. Never the question or the answer
 * (privacy, docs/assistant.md). Written by App\Services\Assistant\Assistant only. Kept for RETENTION_DAYS.
 *
 * @property int|null $user_id
 * @property string $role
 * @property string|null $intent
 * @property bool $success
 * @property string|null $error
 * @property int $prompt_tokens
 * @property int $completion_tokens
 * @property int $total_tokens
 * @property float $estimated_cost
 * @property int $duration_ms
 */
class AssistantLog extends Model
{
    use Prunable;

    public const RETENTION_DAYS = 90;

    public const UPDATED_AT = null;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'success' => 'boolean',
            'prompt_tokens' => 'integer',
            'completion_tokens' => 'integer',
            'total_tokens' => 'integer',
            'estimated_cost' => 'float',
            'duration_ms' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return Builder<self>
     */
    public function prunable(): Builder
    {
        return static::where('created_at', '<', now()->subDays(self::RETENTION_DAYS));
    }
}
