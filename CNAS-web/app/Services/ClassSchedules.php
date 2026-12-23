<?php

namespace App\Services;

use App\Enums\ScheduleSource;
use App\Enums\Weekday;
use App\Models\AcademicTerm;
use App\Models\ClassSchedule;
use App\Models\User;
use App\Services\Cor\ParsedCor;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A student's class schedule (or a teacher's classes): reading it (current term only, rooms matched to the map),
 * working out the next class, adding and editing one class, and filling it from a COR. Shared by the web portal and
 * the mobile app's API.
 */
class ClassSchedules
{
    /** Class times are campus times. The app itself runs on UTC. */
    public const TIMEZONE = 'Asia/Manila';

    public const WRONG_STUDENT_MESSAGE = 'This COR belongs to another student. Please upload your own COR.';

    public const NO_TERM_MESSAGE = 'There is no current term yet, so a schedule cannot be imported. Please try again later.';

    public const NO_TERM_ADD_MESSAGE = 'There is no current term yet, so classes cannot be added.';

    /** The hours Home's day line always shows (6 AM to 8 PM); earlier or later classes make it longer. */
    private const DAY_HOURS = [6, 20];

    /** How many days with classes Home lists under "Coming up". */
    private const COMING_UP_DAYS = 2;

    /** The fewest hours My schedule's timetable shows, so one class doesn't make a tiny one. */
    private const TIMETABLE_HOURS = 8;

    public function __construct(private RoomMatcher $rooms) {}

    /**
     * The student's classes this term, Monday first and by start time, each with its `room` (or null).
     * Empty when there is no current term.
     *
     * @return Collection<int, ClassSchedule>
     */
    public function forUser(User $user): Collection
    {
        $term = AcademicTerm::current();

        if ($term === null) {
            return new Collection;
        }

        $classes = $user->classSchedules()
            ->where('academic_term_id', $term->id)
            ->get()
            ->sortBy(fn (ClassSchedule $class) => [$class->day->number(), $class->starts_at, $class->subject])
            ->values();

        return $this->rooms->attach($classes);
    }

    /**
     * Today's classes on campus time, in order.
     *
     * @param  Collection<int, ClassSchedule>  $classes
     * @return Collection<int, ClassSchedule>
     */
    public function today(Collection $classes, CarbonInterface $now): Collection
    {
        $today = Weekday::fromDate($now->copy()->setTimezone(self::TIMEZONE));

        return $classes->filter(fn (ClassSchedule $class) => $class->day === $today)->sortBy('starts_at')->values();
    }

    /**
     * The class to go to next: the first one today that has not ended (so a class in progress counts), otherwise
     * the first one on the next day that has classes, up to the same day next week.
     *
     * @param  Collection<int, ClassSchedule>  $classes
     * @return array{class: ClassSchedule, when: string}|null `when` is "Now", "Today", "Tomorrow" or a day name.
     */
    public function next(Collection $classes, CarbonInterface $now): ?array
    {
        $now = $now->copy()->setTimezone(self::TIMEZONE);
        $time = $now->format('H:i');

        for ($daysAhead = 0; $daysAhead <= 7; $daysAhead++) {
            $day = Weekday::fromDate($now->copy()->addDays($daysAhead));

            $class = $classes
                ->filter(fn (ClassSchedule $class) => $class->day === $day && ($daysAhead > 0 || $class->ends_at > $time))
                ->sortBy('starts_at')
                ->first();

            if ($class !== null) {
                return [
                    'class' => $class,
                    'when' => match (true) {
                        $daysAhead === 0 => $class->starts_at <= $time ? 'Now' : 'Today',
                        $daysAhead === 1 => 'Tomorrow',
                        default => $day->label(),
                    },
                ];
            }
        }

        return null;
    }

    /**
     * What the portal Home shows (portal/day-line and portal/coming-up), for students and teachers.
     *
     * @param  Collection<int, ClassSchedule>  $classes
     * @return array{
     *     hasClasses: bool,
     *     todayClasses: Collection<int, ClassSchedule>,
     *     focusClass: ClassSchedule|null,
     *     laterClass: array{class: ClassSchedule, when: string}|null,
     *     comingUp: list<array{when: string, date: CarbonInterface, classes: Collection<int, ClassSchedule>}>,
     *     dayHours: array{int, int}
     * } `focusClass`: today's class in progress or the next one today. `laterClass`: the first class after today.
     *   `comingUp`: the next COMING_UP_DAYS days after today that have classes. `dayHours`: the first and last hour of the line, wide enough for the whole week.
     */
    public function home(Collection $classes, CarbonInterface $now): array
    {
        $now = $now->copy()->setTimezone(self::TIMEZONE);
        $today = $this->today($classes, $now);

        return [
            'hasClasses' => $classes->isNotEmpty(),
            'todayClasses' => $today,
            'focusClass' => $today->first(fn (ClassSchedule $class) => $class->ends_at > $now->format('H:i')),
            'laterClass' => $this->next($classes, $now->copy()->endOfDay()),
            'comingUp' => $this->comingUp($classes, $now),
            'dayHours' => [
                min(self::DAY_HOURS[0], intdiv($classes->min->startMinute() ?? PHP_INT_MAX, 60)),
                max(self::DAY_HOURS[1], (int) ceil(($classes->max->endMinute() ?? 0) / 60)),
            ],
        ];
    }

    /**
     * The next days after today that have classes, up to the same day next week. `when` is "Tomorrow" or a day name.
     *
     * @param  Collection<int, ClassSchedule>  $classes
     * @return list<array{when: string, date: CarbonInterface, classes: Collection<int, ClassSchedule>}>
     */
    private function comingUp(Collection $classes, CarbonInterface $now): array
    {
        $days = [];

        for ($daysAhead = 1; $daysAhead <= 7 && count($days) < self::COMING_UP_DAYS; $daysAhead++) {
            $date = $now->copy()->addDays($daysAhead);
            $dayClasses = $this->today($classes, $date);

            if ($dayClasses->isNotEmpty()) {
                $days[] = [
                    'when' => $daysAhead === 1 ? 'Tomorrow' : Weekday::fromDate($date)->label(),
                    'date' => $date,
                    'classes' => $dayClasses,
                ];
            }
        }

        return $days;
    }

    /**
     * Where the classes go on the week's timetable (portal/schedule-page). Classes that overlap stand side by side.
     *
     * @param  Collection<int, ClassSchedule>  $classes
     * @return array{
     *     hours: array{int, int},
     *     shortest: float,
     *     slots: array<int, array{lane: int, lanes: int}>
     * } `hours`: the first and last hour, at least TIMETABLE_HOURS apart. `shortest`: the shortest class, in hours.
     *   `slots`: by class id, its place among the `lanes` classes that share its width.
     */
    public function timetable(Collection $classes): array
    {
        $slots = [];

        foreach ($classes->groupBy(fn (ClassSchedule $class) => $class->day->value) as $dayClasses) {
            $together = []; // class id => lane, of classes that overlap one another
            $ends = []; // the end of the last class in each lane

            foreach ($dayClasses->sortBy(fn (ClassSchedule $class) => $class->startMinute()) as $class) {
                if ($ends !== [] && max($ends) <= $class->startMinute()) {
                    $together = $ends = [];
                }

                $free = array_find_key($ends, fn (int $end) => $end <= $class->startMinute());
                $lane = $free ?? count($ends);
                $ends[$lane] = $class->endMinute();
                $together[$class->id] = $lane;

                foreach ($together as $id => $itsLane) {
                    $slots[$id] = ['lane' => $itsLane, 'lanes' => count($ends)];
                }
            }
        }

        $first = min(24 - self::TIMETABLE_HOURS, intdiv($classes->min->startMinute() ?? 0, 60));

        return [
            'hours' => [$first, max($first + self::TIMETABLE_HOURS, (int) ceil(($classes->max->endMinute() ?? 0) / 60))],
            'shortest' => round(max(15, $classes->min(fn (ClassSchedule $class) => $class->endMinute() - $class->startMinute()) ?? 60) / 60, 4),
            'slots' => $slots,
        ];
    }

    /**
     * Add a class by hand to the current term (SaveClassScheduleRequest::classAttributes). Null when there is no
     * current term.
     *
     * @param  array{subject: string, section: ?string, day: string, starts_at: string, ends_at: string, room_text: string}  $attributes
     */
    public function add(User $user, array $attributes): ?ClassSchedule
    {
        $term = AcademicTerm::current();

        if ($term === null) {
            return null;
        }

        return $user->classSchedules()->create([
            ...$attributes,
            'academic_term_id' => $term->id,
            'source' => ScheduleSource::Manual,
        ]);
    }

    /**
     * Save an edit. A COR row the student really changes becomes a manual row, so a later import keeps the change;
     * saving it unchanged keeps the COR text and source.
     *
     * @param  array{subject: string, section: ?string, day: string, starts_at: string, ends_at: string, room_text: string}  $attributes
     */
    public function update(ClassSchedule $class, array $attributes): void
    {
        // The same room picked again keeps its text as written ("CompLab1" from a COR is the room r6): not a change.
        if ($this->rooms->match($attributes['room_text'])?->is($this->rooms->match($class->room_text))) {
            $attributes['room_text'] = $class->room_text;
        }

        // Compared as shown, not with isDirty(): the database's "16:00:00" is the form's "16:00".
        $changed = collect($attributes)->contains(function (?string $value, string $field) use ($class): bool {
            $current = $class->getAttribute($field);

            return (string) ($current instanceof Weekday ? $current->value : $current) !== (string) $value;
        });

        if ($changed) {
            $class->fill([...$attributes, 'source' => ScheduleSource::Manual])->save();
        }
    }

    /**
     * "15 classes imported from your COR. 2 classes you changed by hand were kept."
     *
     * @param  array{imported: int, kept: int}  $result
     */
    public static function importMessage(array $result): string
    {
        $message = $result['imported'].' '.Str::plural('class', $result['imported']).' imported from your COR.';

        if ($result['kept'] > 0) {
            $message .= ' '.$result['kept'].' '.Str::plural('class', $result['kept']).' you changed by hand '.($result['kept'] === 1 ? 'was' : 'were').' kept.';
        }

        return $message;
    }

    /**
     * "Import from COR": the COR must be the student's own. See replaceCorRows().
     *
     * @return array{imported: int, kept: int}
     *
     * @throws ValidationException (key "cor")
     */
    public function importFromCor(User $user, ParsedCor $cor, AcademicTerm $term): array
    {
        if ($cor->studentId !== $user->school_id) {
            throw ValidationException::withMessages(['cor' => self::WRONG_STUDENT_MESSAGE]);
        }

        return $this->replaceCorRows($user, $term, $cor->meetings());
    }

    /**
     * Replace the student's COR rows for the term with these meetings. Manual rows (added or changed by hand) are
     * left alone, and a COR meeting is skipped when a manual row already covers that subject on that day, so a
     * class the student changed does not come back as a duplicate.
     *
     * @param  list<array{subject: string, section: ?string, day: string, starts_at: string, ends_at: string, room_text: string}>  $meetings
     * @return array{imported: int, kept: int} Rows saved, and COR meetings skipped for a manual row.
     */
    public function replaceCorRows(User $user, AcademicTerm $term, array $meetings): array
    {
        return DB::transaction(function () use ($user, $term, $meetings) {
            $rows = $user->classSchedules()->where('academic_term_id', $term->id);

            (clone $rows)->where('source', ScheduleSource::Cor)->delete();

            $key = fn (string $subject, string $day): string => RoomMatcher::normalize($subject).'|'.$day;
            $manual = $rows->get()->mapWithKeys(fn (ClassSchedule $class) => [$key($class->subject, $class->day->value) => true]);

            $new = array_values(array_filter($meetings, fn (array $meeting) => ! $manual->has($key($meeting['subject'], $meeting['day']))));

            $user->classSchedules()->createMany(array_map(fn (array $meeting) => [
                ...$meeting,
                'academic_term_id' => $term->id,
                'source' => ScheduleSource::Cor,
            ], $new));

            return ['imported' => count($new), 'kept' => count($meetings) - count($new)];
        });
    }
}
