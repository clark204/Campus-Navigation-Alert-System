<?php

namespace App\Services\Assistant;

use App\Enums\ConcernTopic;
use App\Enums\RoomType;
use App\Enums\UserRole;
use App\Http\Resources\AlertResource;
use App\Models\Alert;
use App\Models\ClassSchedule;
use App\Models\EmergencyContact;
use App\Models\Room;
use App\Models\User;
use App\Services\ClassSchedules;
use App\Services\RoomMatcher;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * The Phase 1 tools of "Ask TCC NAV". Read-only: nothing here writes or sends anything. Each one reads our own data,
 * and the personal ones only the signed-in user's own rows ($user is always the person asking; a tool never takes a
 * user id from the model). Arguments come from the model, so they are cut to length and checked here.
 */
class AssistantTools
{
    /** Rooms shown for one search, each with its own "Show route". */
    public const MAX_PLACES = 3;

    /** Words people use for a comfort room. */
    private const CR_WORDS = ['cr', 'comfortroom', 'toilet', 'toilets', 'restroom', 'restrooms', 'bathroom', 'washroom', 'banyo', 'kasilyas', 'lavatory', 'cubicle'];

    /** Words that say nothing about which place ("where is the office of the registrar"). */
    private const FILLER_WORDS = ['where', 'is', 'the', 'a', 'an', 'of', 'to', 'in', 'at', 'room', 'office', 'building', 'bldg', 'find', 'nasaan', 'asa', 'ang', 'sa', 'ng', 'diin', 'ba'];

    public function __construct(private ClassSchedules $schedules) {}

    /**
     * The user's next class from their own schedule (students: My schedule; faculty: My classes). Staff don't teach.
     */
    public function nextClass(User $user): ToolResult
    {
        if (! in_array($user->role, [UserRole::Student, UserRole::Faculty], true)) {
            return ToolResult::fixed(
                'Staff accounts don’t have a class schedule in TCC NAV. If you teach, ask the administrator to switch your account to Faculty.',
                [self::page('Help & contact', 'help')],
            );
        }

        $classes = $this->schedules->forUser($user);
        $listName = $user->role === UserRole::Faculty ? 'My classes' : 'My schedule';

        if ($classes->isEmpty()) {
            return ToolResult::fixed(
                "You have no classes saved for this term yet. Add them in {$listName}".($user->role === UserRole::Student ? ' or import your COR.' : '.'),
                [self::page($listName, 'schedule')],
            );
        }

        $next = $this->schedules->next($classes, now());
        if ($next === null) {
            return ToolResult::fixed("You have no classes in the next 7 days in {$listName}.", [self::page($listName, 'schedule')]);
        }

        /** @var ClassSchedule $class */
        $class = $next['class'];
        // RoomMatcher only loads id, code and name: the full room with its building gives the location label.
        $room = $class->room ? Room::query()->with('building')->find($class->room->id) : null;

        $where = match (true) {
            $room !== null => "{$room->name}, {$room->locationLabel()}",
            strcasecmp($class->room_text, 'online') === 0 => 'online class',
            strcasecmp($class->room_text, 'tba') === 0 => 'room not announced yet (TBA)',
            default => "{$class->room_text} (not on the campus map yet)",
        };

        $facts = implode("\n", [
            'The user\'s next class (from their own '.$listName.'):',
            "- Subject: {$class->subject}".($class->section ? ", section {$class->section}" : ''),
            "- When: {$next['when']} ({$class->day->label()}), {$class->timeLabel()} campus time",
            "- Where: {$where}",
            $room !== null ? '- A "Show route" button to the room is shown under your reply.' : '- No route: the room is not on the map.',
        ]);

        $card = ['type' => 'class', 'class' => [
            'subject' => $class->subject,
            'section' => $class->section,
            'when' => $next['when'],
            'day' => $class->day->label(),
            'time' => $class->timeLabel(),
            'room' => $room?->name ?? $class->room_text,
            'location' => $room?->locationLabel(),
        ]];

        return new ToolResult(facts: $facts, actions: $room ? [self::route($room)] : [], cards: [$card]);
    }

    /**
     * Rooms, offices and comfort rooms on the campus map that match what the user typed.
     */
    public function findPlace(string $query): ToolResult
    {
        $query = Str::limit(trim(strip_tags($query)), 80, '');

        if ($query === '') {
            return ToolResult::fixed('Which place are you looking for? For example “Registrar”, “Library” or “ComLab 2”.', [self::page('Campus map', 'map')]);
        }

        $rooms = $this->searchRooms($query);

        if ($rooms->isEmpty()) {
            return ToolResult::fixed(
                "I couldn’t find “{$query}” on the campus map. Try the Campus map’s list of places, or ask the administrator in Help & contact.",
                [self::page('Campus map', 'map'), self::page('Help & contact', 'help')],
            );
        }

        $facts = "Places on the TCC campus map that match \"{$query}\" (best first; each has a \"Show route\" button under your reply):\n"
            .$rooms->map(fn (Room $room) => "- {$room->name} ({$room->type->label()}): {$room->locationLabel()}")->join("\n");

        return new ToolResult(facts: $facts, actions: $rooms->map(fn (Room $room) => self::route($room, $rooms->count() > 1))->values()->all());
    }

    /**
     * The current alert exactly as the administrator wrote it, plus the emergency numbers. Never rewritten by the model.
     */
    public function activeAlert(): ToolResult
    {
        $alert = Alert::current();
        $contacts = $this->contactsCard();

        if ($alert === null) {
            return ToolResult::fixed('There is no emergency alert right now. If something is wrong, call one of the campus emergency numbers.', cards: $contacts ? [$contacts] : []);
        }

        $card = ['type' => 'alert', 'alert' => (new AlertResource($alert))->resolve()];

        if (! $alert->isActive()) {
            return ToolResult::fixed('No alert is active now. This is the last one, which has ended:', cards: [$card]);
        }

        return ToolResult::fixed(
            'This is the official alert from TCC. Follow its instructions exactly as written.',
            cards: array_values(array_filter([$card, $contacts])),
        );
    }

    /**
     * The campus emergency numbers from Settings (only the ones the admin shows).
     */
    public function emergencyContacts(): ToolResult
    {
        $card = $this->contactsCard();

        if ($card === null) {
            return ToolResult::fixed('No campus emergency numbers are listed yet. If you are in danger, call 911.', [self::page('Help & contact', 'help')]);
        }

        return ToolResult::fixed('These are the campus emergency numbers. Tap one to call.', cards: [$card]);
    }

    /**
     * The sections of the help guide (resources/assistant/app-help.md) that match the topic, or the whole guide.
     */
    public function appHelp(string $topic): ToolResult
    {
        $sections = self::helpSections();
        $words = collect(preg_split('/[^a-z0-9]+/', strtolower($topic)) ?: [])
            ->filter(fn (string $word) => strlen($word) >= 3 && ! in_array($word, self::FILLER_WORDS, true));

        $matched = $words->isEmpty() ? [] : array_values(array_filter(
            $sections,
            fn (string $section) => $words->contains(fn (string $word) => str_contains(strtolower($section), $word)),
        ));

        $guide = implode("\n\n", $matched !== [] ? array_slice($matched, 0, 3) : $sections);

        return new ToolResult(facts: "From the TCC NAV help guide:\n\n{$guide}", actions: [self::page('Help & contact', 'help')]);
    }

    /**
     * A concern for the administrator, filled in but NOT sent: the card's Send button posts it to the existing
     * concerns endpoint only after the user confirms.
     *
     * @param  array<string, mixed>  $args  {topic?, place?, description?} from the model
     */
    public function draftConcern(array $args): ToolResult
    {
        $description = Str::limit(trim(strip_tags((string) ($args['description'] ?? ''))), 1000, '');
        $placeText = Str::limit(trim(strip_tags((string) ($args['place'] ?? ''))), 80, '');

        if (mb_strlen($description) < 10) {
            return ToolResult::fixed('Tell me what the problem is and where it is, and I’ll draft a report for the administrator.');
        }

        $room = $placeText !== '' ? $this->searchRooms($placeText)->first() : null;
        $place = $room ? "{$room->name}, {$room->locationLabel()}" : $placeText;
        $topic = ConcernTopic::tryFrom((string) ($args['topic'] ?? '')) ?? ($place !== '' ? ConcernTopic::Map : ConcernTopic::Other);

        return ToolResult::fixed(
            'Here’s a draft for the administrator. Check it and change anything, then tap Send. Nothing is sent until you do.',
            cards: [['type' => 'concern_draft', 'draft' => [
                'topic' => $topic->value,
                'topic_label' => $topic->label(),
                'topics' => collect(ConcernTopic::cases())->map(fn (ConcernTopic $case) => ['value' => $case->value, 'label' => $case->label()])->all(),
                'place' => $place !== '' ? $place : null,
                'message' => $description.($place !== '' ? "\n\nPlace: {$place}" : ''),
            ]]],
        );
    }

    /**
     * The guide's "## " sections, without the comment at the top.
     *
     * @return list<string>
     */
    public static function helpSections(): array
    {
        $text = (string) preg_replace('/<!--.*?-->/s', '', (string) file_get_contents(resource_path('assistant/app-help.md')));

        return array_values(array_filter(array_map('trim', preg_split('/^(?=## )/m', $text) ?: []), fn (string $part) => str_starts_with($part, '## ')));
    }

    /**
     * The best matches for what was typed: comfort-room words find comfort rooms; otherwise room names, codes, doors and
     * buildings are scored, best first.
     *
     * @return Collection<int, Room>
     */
    private function searchRooms(string $query): Collection
    {
        $rooms = Room::query()->with('building')->get();
        $words = collect(preg_split('/[^a-z0-9]+/', strtolower($query)) ?: [])
            ->reject(fn (string $word) => $word === '' || in_array($word, self::FILLER_WORDS, true))
            ->values();
        $needle = RoomMatcher::normalize($words->join(' ') ?: $query);

        if ($needle === '') {
            return new Collection;
        }

        if (in_array($needle, self::CR_WORDS, true) || $words->contains(fn (string $word) => in_array($word, self::CR_WORDS, true))) {
            return $rooms->where('type', RoomType::Cr)
                ->sortBy(fn (Room $room) => $room->locationLabel().' '.$room->name, SORT_NATURAL)
                ->take(self::MAX_PLACES)->values();
        }

        return $rooms
            ->map(function (Room $room) use ($needle, $words): array {
                $name = RoomMatcher::normalize($room->name);
                $building = RoomMatcher::normalize($room->buildingLabel().' '.$room->building->name);
                $everything = $name.RoomMatcher::normalize((string) $room->door).$building;

                $score = match (true) {
                    $name === $needle => 100,
                    RoomMatcher::normalize($room->code) === $needle => 90,
                    str_contains($name, $needle) => 70,
                    $words->isNotEmpty() && $words->every(fn (string $word) => str_contains($everything, RoomMatcher::normalize($word))) => 60,
                    strlen($name) >= 4 && str_contains($needle, $name) => 50,
                    str_contains($building, $needle) => 30,
                    default => 0,
                };

                return ['room' => $room, 'score' => $score];
            })
            ->filter(fn (array $match) => $match['score'] > 0)
            ->sortBy([['score', 'desc'], [fn (array $a, array $b) => strnatcasecmp($a['room']->name, $b['room']->name)]])
            ->take(self::MAX_PLACES)
            ->pluck('room')
            ->values();
    }

    /**
     * @return array{type: 'contacts', contacts: list<array{name: string, phone: string, tel: string, note: ?string}>}|null
     */
    private function contactsCard(): ?array
    {
        $contacts = EmergencyContact::listed();

        return $contacts->isEmpty() ? null : ['type' => 'contacts', 'contacts' => $contacts->map(fn (EmergencyContact $contact) => [
            'name' => $contact->name,
            'phone' => (string) $contact->phone,
            'tel' => $contact->telHref(),
            'note' => $contact->note,
        ])->values()->all()];
    }

    /**
     * @return array{type: 'route', label: string, room: string, name: string}
     */
    private static function route(Room $room, bool $named = false): array
    {
        return ['type' => 'route', 'label' => $named ? "Route to {$room->name}" : 'Show route', 'room' => $room->code, 'name' => $room->name];
    }

    /**
     * A page of the portal; each client maps the key to its own screen (help, schedule, map, settings).
     *
     * @return array{type: 'page', label: string, page: string}
     */
    public static function page(string $label, string $page): array
    {
        return ['type' => 'page', 'label' => $label, 'page' => $page];
    }
}
