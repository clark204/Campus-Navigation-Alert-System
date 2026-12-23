<?php

namespace Tests\Feature\Schedule;

use App\Enums\Semester;
use App\Enums\UserRole;
use App\Enums\Weekday;
use App\Models\AcademicTerm;
use App\Models\ClassSchedule;
use App\Models\Room;
use App\Models\User;
use App\Services\ClassSchedules;
use Database\Seeders\CollegeSeeder;
use Database\Seeders\ProgramSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * The next class, and the day line and "Coming up" on the student's Home. 2026-11-16 is a Monday; times are campus time (Asia/Manila, UTC+8).
 */
class NextClassTest extends TestCase
{
    use RefreshDatabase;

    private User $student;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([CollegeSeeder::class, ProgramSeeder::class]);
        AcademicTerm::factory()->term('2026-2027', Semester::First)->current()->create();
        $this->student = User::factory()->create(['role' => UserRole::Student, 'program_code' => 'BSIT']);
    }

    /**
     * Monday 08:00-09:30 (IT 101), Monday 13:00-14:30 (IT 102) and Wednesday 10:00-11:30 (IT 103).
     *
     * @return Collection<int, ClassSchedule>
     */
    private function classes(): Collection
    {
        $class = ClassSchedule::factory()->for($this->student);

        return new Collection([
            $class->at(Weekday::Mon, '13:00', '14:30')->create(['subject' => 'IT 102']),
            $class->at(Weekday::Mon, '08:00', '09:30')->create(['subject' => 'IT 101']),
            $class->at(Weekday::Wed, '10:00', '11:30')->create(['subject' => 'IT 103']),
        ]);
    }

    #[DataProvider('moments')]
    public function test_the_next_class_is_the_first_one_that_has_not_ended(string $campusTime, string $subject, string $when): void
    {
        $next = app(ClassSchedules::class)->next($this->classes(), Carbon::parse($campusTime, 'Asia/Manila'));

        $this->assertSame([$subject, $when], [$next['class']->subject, $next['when']]);
    }

    /**
     * @return array<string, array{string, string, string}>
     */
    public static function moments(): array
    {
        return [
            'before the first class today' => ['2026-11-16 07:00', 'IT 101', 'Today'],
            'a class in progress is still next' => ['2026-11-16 08:30', 'IT 101', 'Now'],
            'a class that just ended is skipped' => ['2026-11-16 09:30', 'IT 102', 'Today'],
            'after the last class today' => ['2026-11-16 15:00', 'IT 103', 'Wednesday'],
            'the day before' => ['2026-11-17 12:00', 'IT 103', 'Tomorrow'],
            'the week wraps around' => ['2026-11-19 09:00', 'IT 101', 'Monday'],
            'same day next week' => ['2026-11-18 12:00', 'IT 101', 'Monday'],
        ];
    }

    public function test_the_time_is_read_on_campus_time_not_utc(): void
    {
        // Sunday 23:30 UTC is already Monday 07:30 on campus.
        $next = app(ClassSchedules::class)->next($this->classes(), Carbon::parse('2026-11-15 23:30', 'UTC'));

        $this->assertSame(['IT 101', 'Today'], [$next['class']->subject, $next['when']]);
    }

    public function test_there_is_no_next_class_without_classes(): void
    {
        $this->assertNull(app(ClassSchedules::class)->next(new Collection, now()));
    }

    public function test_home_shows_today_on_the_day_line_with_directions_to_the_next_class(): void
    {
        Room::factory()->create(['code' => 'r6', 'name' => 'ComLab 1']);
        [$afternoon, $morning, $wednesday] = $this->classes()->all();
        $afternoon->update(['room_text' => 'CompLab1']);

        $this->homeAt('2026-11-16 10:00')
            ->assertSeeInOrder(['Monday, 2 classes', 'IT 101 is finished', 'IT 102 starts at 1:00 PM', '1:00 – 2:30 PM', 'ComLab 1', 'Coming up'])
            ->assertSee(route('navigate').'?to=r6', false)
            ->assertSee('data-day-detail="'.$afternoon->id.'" >', false)
            ->assertSee('data-day-detail="'.$morning->id.'"  hidden >', false)
            ->assertDontSee('data-day-class="'.$wednesday->id.'"', false);
    }

    public function test_home_says_when_the_next_class_is_once_today_is_over(): void
    {
        $this->classes();

        $this->homeAt('2026-11-16 15:00')->assertSeeInOrder(['That’s all for today', 'Wednesday: IT 103 at 10:00 AM']);
        $this->homeAt('2026-11-17 09:00')->assertSeeInOrder(['Tuesday, no classes', 'No classes today', 'Tomorrow: IT 103 at 10:00 AM']);
    }

    public function test_coming_up_lists_the_next_two_days_with_classes_and_directions_to_their_rooms(): void
    {
        Room::factory()->create(['code' => 'r6', 'name' => 'ComLab 1']);
        $this->classes()->firstWhere('subject', 'IT 103')->update(['room_text' => 'ComLab 1']);
        ClassSchedule::factory()->for($this->student)->at(Weekday::Tue, '07:00', '09:00')->create(['subject' => 'IT 104', 'room_text' => 'ONLINE']);

        $this->homeAt('2026-11-16 10:00')
            ->assertSeeInOrder(['Coming up', 'Tomorrow', 'Tuesday, Nov 17', '7:00 AM', 'to 9:00 AM', 'IT 104', 'ONLINE', 'Wednesday', 'Nov 18', '10:00 AM', 'IT 103', 'ComLab 1'])
            ->assertSee(route('navigate').'?to=r6', false);
    }

    /**
     * @param  list<array{string, list<string>}>  $expected
     */
    #[TestWith(['2026-11-16 23:30', [['Wednesday', ['IT 103']], ['Monday', ['IT 101', 'IT 102']]]])]
    #[TestWith(['2026-11-15 23:30', [['Tomorrow', ['IT 101', 'IT 102']], ['Wednesday', ['IT 103']]]])]
    public function test_coming_up_skips_days_without_classes_and_goes_on_into_next_week(string $campusTime, array $expected): void
    {
        $home = app(ClassSchedules::class)->home($this->classes(), Carbon::parse($campusTime, 'Asia/Manila')->utc());

        $this->assertSame($expected, array_map(fn (array $day) => [$day['when'], $day['classes']->pluck('subject')->all()], $home['comingUp']));
    }

    /**
     * @param  array{string, string}  $times
     * @param  array{int, int}  $hours
     */
    #[TestWith([['08:00', '09:30'], [6, 20]])]
    #[TestWith([['05:30', '07:00'], [5, 20]])]
    #[TestWith([['18:00', '21:30'], [6, 22]])]
    public function test_the_day_line_is_long_enough_for_the_earliest_and_latest_class(array $times, array $hours): void
    {
        $class = ClassSchedule::factory()->for($this->student)->at(Weekday::Sat, ...$times)->create();

        $this->assertSame($hours, app(ClassSchedules::class)->home(new Collection([$class]), now())['dayHours']);
    }

    private function homeAt(string $campusTime): TestResponse
    {
        $this->travelTo(Carbon::parse($campusTime, 'Asia/Manila'));

        return $this->actingAs($this->student)->get(route('student.dashboard'))->assertOk();
    }

    public function test_home_points_a_student_without_a_schedule_to_import_and_add(): void
    {
        $this->actingAs($this->student)
            ->get(route('student.dashboard'))
            ->assertOk()
            ->assertSee('Your day starts with a schedule')
            ->assertSee(route('student.schedule.import'), false)
            ->assertSee(route('student.schedule.create'), false);
    }
}
