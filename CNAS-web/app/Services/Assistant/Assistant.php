<?php

namespace App\Services\Assistant;

use App\Enums\UserRole;
use App\Http\Resources\AlertResource;
use App\Models\Alert;
use App\Models\AssistantLog;
use App\Models\Building;
use App\Models\User;
use App\Services\ContactDetails;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use JsonException;

/**
 * "Ask TCC NAV" (docs/assistant.md). One question goes through two steps, both on the server:
 *
 * 1. Route: the model only picks what to do, as JSON {"intent": …, "args": {…}}. We parse it ourselves (no gateway tool
 *    calls) and only accept the intents on our list for the user's role.
 * 2. Run the tool against our own database for the signed-in user (AssistantTools), then either send our fixed wording
 *    (refusals, the official alert, a concern draft) or ask the model to write a short reply from the tool's facts.
 *
 * The rules are in the prompts AND here: off-topic gets our refusal; emergency words never get model-written safety
 * advice (they get the official alert or the emergency numbers); nothing is ever sent (a concern is a draft card the
 * user confirms). Every question is logged without its text (AssistantLog).
 */
class Assistant
{
    /** What the model may pick in step 1 (Phase 1, students, faculty and staff). Phase 2 adds admin tools per role. */
    public const INTENTS = ['next_class', 'find_place', 'active_alert', 'emergency_contacts', 'app_help', 'draft_concern', 'answer', 'off_topic'];

    public const REFUSAL = 'Sorry, I can only help with Tagoloan Community College, the campus and the TCC NAV app. Try “Where’s my next class?” or “Where is the Registrar?”.';

    /** What the kept conversation says for a concern draft (the card itself isn't kept). */
    public const DRAFT_HISTORY = 'I showed a draft report for the administrator here. It is only sent if you tapped Send; ask again to see a new draft.';

    /** Longest reply kept from the model (2–4 short sentences). */
    public const REPLY_MAX = 600;

    /** Words that mean someone may be in danger: the model never answers these itself. English, Filipino and Bisaya. */
    private const EMERGENCY_WORDS = [
        'emergency', 'fire', 'smoke', 'earthquake', 'flood', 'typhoon', 'bomb', 'gunman', 'shooter', 'injured', 'bleeding',
        'unconscious', 'evacuate', 'evacuation', 'tsunami', 'sunog', 'lindol', 'linog', 'baha', 'bagyo', 'tabang', 'saklolo',
    ];

    public function __construct(private AiGateway $gateway, private AssistantTools $tools, private ContactDetails $contactDetails) {}

    /**
     * Whether this user can use the assistant at all (Phase 1: the portals; the admin's tools are Phase 2).
     */
    public static function availableTo(?User $user): bool
    {
        return (bool) config('assistant.enabled')
            && $user !== null
            && in_array($user->role, [UserRole::Student, UserRole::Faculty, UserRole::Staff], true);
    }

    /**
     * Answer one question. The payload is what both clients get: the reply, its buttons and cards, and the active
     * alert (shown at the top of the panel while there is one).
     *
     * @return array{reply: string, intent: string, actions: list<array<string, mixed>>, cards: list<array<string, mixed>>, alert: array<string, mixed>|null}
     *
     * @throws AiGatewayException
     */
    public function ask(User $user, string $message): array
    {
        $started = hrtime(true);
        $usage = ['prompt_tokens' => 0, 'completion_tokens' => 0, 'total_tokens' => 0, 'estimated_cost' => 0.0];
        $intent = null;

        try {
            $history = $this->history($user);
            ['intent' => $intent, 'args' => $args] = $this->route($message, $history, $usage);
            $intent = $this->guardIntent($intent, $message);

            $result = $this->run($user, $intent, $args);
            $reply = $result->fixedReply ?? $this->write($message, (string) $result->facts, $history, $usage);

            // History keeps text only (no cards), so a draft's "tap Send" would point at nothing after a reload.
            $this->remember($user, $message, $intent === 'draft_concern' && $result->cards !== [] ? self::DRAFT_HISTORY : $reply);
            $this->log($user, $intent, $usage, $started);

            return [
                'reply' => $reply,
                'intent' => $intent,
                'actions' => $result->actions,
                'cards' => $result->cards,
                'alert' => self::activeAlert(),
            ];
        } catch (AiGatewayException $exception) {
            $this->log($user, $intent, $usage, $started, $exception->reason);

            throw $exception;
        }
    }

    /**
     * The active alert as the banner shows it (null when none): the panel pins it at the top.
     *
     * @return array<string, mixed>|null
     */
    public static function activeAlert(): ?array
    {
        $alert = Alert::current();

        return $alert?->isActive() ? (new AlertResource($alert))->resolve() : null;
    }

    /**
     * The kept conversation, oldest first, for the panel and as context: [{role: user|assistant, content}].
     *
     * @return list<array{role: 'user'|'assistant', content: string}>
     */
    public function history(User $user): array
    {
        $stored = Cache::get(self::historyKey($user));
        if (! is_string($stored)) {
            return [];
        }

        try {
            $messages = json_decode(Crypt::decryptString($stored), true, 4, JSON_THROW_ON_ERROR);
        } catch (DecryptException|JsonException) {
            return [];
        }

        return is_array($messages) ? array_values($messages) : [];
    }

    public function forget(User $user): void
    {
        Cache::forget(self::historyKey($user));
    }

    /**
     * Step 1: which tool, with which arguments. A reply that isn't our JSON counts as a general question.
     *
     * @param  list<array{role: 'user'|'assistant', content: string}>  $history
     * @param  array{prompt_tokens: int, completion_tokens: int, total_tokens: int, estimated_cost: float}  $usage
     * @return array{intent: string, args: array<string, mixed>}
     */
    private function route(string $message, array $history, array &$usage): array
    {
        $reply = $this->gateway->chat(AssistantPrompts::router(), AssistantPrompts::routerKnowledge(), $message, $history);
        $this->add($usage, $reply);

        $decoded = self::firstJsonObject($reply->text);
        $intent = is_string($decoded['intent'] ?? null) ? $decoded['intent'] : 'answer';
        $args = is_array($decoded['args'] ?? null) ? $decoded['args'] : [];

        return ['intent' => in_array($intent, self::INTENTS, true) ? $intent : 'answer', 'args' => $args];
    }

    /**
     * Rules the model can't overrule: a question with emergency words is never answered by the model itself.
     */
    private function guardIntent(string $intent, string $message): string
    {
        if (in_array($intent, ['answer', 'app_help', 'off_topic'], true) && self::mentionsEmergency($message)) {
            return self::activeAlert() !== null ? 'active_alert' : 'emergency_contacts';
        }

        return $intent;
    }

    /**
     * @param  array<string, mixed>  $args
     */
    private function run(User $user, string $intent, array $args): ToolResult
    {
        $text = fn (string $key): string => is_scalar($args[$key] ?? null) ? (string) $args[$key] : '';

        return match ($intent) {
            'next_class' => $this->tools->nextClass($user),
            'find_place' => $this->tools->findPlace($text('query')),
            'active_alert' => $this->tools->activeAlert(),
            'emergency_contacts' => $this->tools->emergencyContacts(),
            'app_help' => $this->tools->appHelp($text('topic')),
            'draft_concern' => $this->tools->draftConcern($args),
            'off_topic' => ToolResult::fixed(self::REFUSAL),
            default => new ToolResult(facts: $this->generalKnowledge(), actions: [AssistantTools::page('Help & contact', 'help')]),
        };
    }

    /**
     * Step 2: a short reply in the model's words, from the tool's facts only.
     *
     * @param  list<array{role: 'user'|'assistant', content: string}>  $history
     * @param  array{prompt_tokens: int, completion_tokens: int, total_tokens: int, estimated_cost: float}  $usage
     */
    private function write(string $message, string $facts, array $history, array &$usage): string
    {
        $reply = $this->gateway->chat(AssistantPrompts::writer(), $facts, $message, $history);
        $this->add($usage, $reply);

        return self::tidy($reply->text);
    }

    /**
     * What the assistant may say about TCC in general: the help guide's topics, the buildings on the map and the
     * administrator's public contact details. Anything else: "not sure, ask in Help & contact".
     */
    private function generalKnowledge(): string
    {
        $contact = $this->contactDetails->all();
        $buildings = Building::query()->whereIn('type', ['building', 'facility'])->orderBy('name')->get()
            ->map(fn (Building $building) => $building->knownName())->unique()->join(', ');
        $topics = collect(AssistantTools::helpSections())->map(fn (string $section) => trim(Str::before(Str::after($section, '## '), "\n")))->join(', ');

        return implode("\n", [
            'TCC NAV is the campus navigation and emergency alert system of Tagoloan Community College (TCC), Tagoloan, Misamis Oriental, Philippines. It has a website and an Android app.',
            'Students, faculty and staff use it for directions on campus, their class schedule, saved places, emergency alerts and messages to the administrator (Help & contact).',
            "Buildings and facilities on the campus map: {$buildings}.",
            "The help guide covers: {$topics}.",
            'Administrator contact (public): email '.($contact['email'] ?? '').', phone '.($contact['phone'] ?? '').', address '.($contact['address'] ?? '').'.',
            'Anything not written here (enrollment, grades, fees, events, office hours, people) is not in TCC NAV: say you are not sure and point to Help & contact.',
        ]);
    }

    /**
     * The model's reply as plain text, 2–4 sentences: no Markdown, cut at a sentence end before REPLY_MAX.
     */
    public static function tidy(string $text): string
    {
        $text = trim((string) preg_replace(['/[*_`#>]+/', '/\s+/'], ['', ' '], $text));

        if (mb_strlen($text) <= self::REPLY_MAX) {
            return $text;
        }

        $cut = mb_substr($text, 0, self::REPLY_MAX);
        $end = max((int) mb_strrpos($cut, '. '), (int) mb_strrpos($cut, '! '), (int) mb_strrpos($cut, '? '));

        return $end > 0 ? mb_substr($cut, 0, $end + 1) : rtrim($cut).'…';
    }

    public static function mentionsEmergency(string $message): bool
    {
        return (bool) preg_match('/\b('.implode('|', self::EMERGENCY_WORDS).')\b/iu', $message);
    }

    /**
     * The first {...} in the text, decoded (models sometimes wrap JSON in words or ``` fences).
     *
     * @return array<string, mixed>
     */
    public static function firstJsonObject(string $text): array
    {
        $start = strpos($text, '{');
        $end = strrpos($text, '}');
        if ($start === false || $end === false || $end < $start) {
            return [];
        }

        $decoded = json_decode(substr($text, $start, $end - $start + 1), true);

        return is_array($decoded) ? $decoded : [];
    }

    private function remember(User $user, string $message, string $reply): void
    {
        $turns = (int) config('assistant.history_turns', 6);
        $messages = array_slice([
            ...$this->history($user),
            ['role' => 'user', 'content' => $message],
            ['role' => 'assistant', 'content' => $reply],
        ], -2 * $turns);

        Cache::put(
            self::historyKey($user),
            Crypt::encryptString((string) json_encode($messages)),
            now()->addMinutes((int) config('assistant.history_minutes', 120)),
        );
    }

    /**
     * @param  array{prompt_tokens: int, completion_tokens: int, total_tokens: int, estimated_cost: float}  $usage
     */
    private function add(array &$usage, AiReply $reply): void
    {
        $usage['prompt_tokens'] += $reply->promptTokens;
        $usage['completion_tokens'] += $reply->completionTokens;
        $usage['total_tokens'] += $reply->totalTokens;
        $usage['estimated_cost'] += $reply->estimatedCost;
    }

    /**
     * One row per question, never its text.
     *
     * @param  array{prompt_tokens: int, completion_tokens: int, total_tokens: int, estimated_cost: float}  $usage
     */
    private function log(User $user, ?string $intent, array $usage, int|float $started, ?string $error = null): void
    {
        AssistantLog::create([
            'user_id' => $user->id,
            'role' => $user->role->value,
            'intent' => $intent,
            'success' => $error === null,
            'error' => $error,
            ...$usage,
            'duration_ms' => (int) round((hrtime(true) - $started) / 1_000_000),
        ]);
    }

    private static function historyKey(User $user): string
    {
        return 'assistant.history.'.$user->id;
    }
}
