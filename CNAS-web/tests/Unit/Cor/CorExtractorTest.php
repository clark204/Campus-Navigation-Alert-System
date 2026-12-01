<?php

namespace Tests\Unit\Cor;

use App\Enums\Semester;
use App\Services\Cor\CorExtractor;
use App\Services\Cor\CorParseException;
use Database\Seeders\CollegeSeeder;
use Database\Seeders\ProgramSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\CorFixture;
use Tests\TestCase;

/**
 * Uses the framework TestCase because the program lookup reads the programs table.
 */
class CorExtractorTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([CollegeSeeder::class, ProgramSeeder::class]);
    }

    /**
     * @param  array<string, mixed>  $expected
     */
    #[DataProvider('fixtures')]
    public function test_each_layout_parses(string $fixture, array $expected): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::text($fixture));

        $this->assertSame($expected, [
            'student_id' => $cor->studentId,
            'name' => $cor->fullName,
            'program' => $cor->program,
            'program_code' => $cor->programCode,
            'academic_year' => $cor->academicYear,
            'semester' => $cor->semester,
            'date_enrolled' => $cor->dateEnrolled,
            'subjects' => count($cor->subjects),
            'total_units' => $cor->totalUnits,
        ]);
        $this->assertSame($cor->totalUnits, array_sum(array_column($cor->subjects, 'units')));
        $this->assertCount(2, $cor->copies);
        $this->assertSame($cor->copies[0], $cor->copies[1]);
    }

    /**
     * @return array<string, array{string, array<string, mixed>}>
     */
    public static function fixtures(): array
    {
        $current = [
            'student_id' => '20240001',
            'name' => 'Juan Miguel Dela Cruz S',
            'program' => 'BSIT',
            'program_code' => 'BSIT',
            'academic_year' => '2026-2027',
            'semester' => Semester::First,
            'date_enrolled' => '2026-07-08',
            'subjects' => 9,
            'total_units' => 27.0,
        ];

        return [
            'current layout (pdftotext)' => [CorFixture::CURRENT_LAYOUT, $current],
            'current layout (smalot, units glued to the day)' => [CorFixture::CURRENT_SMALOT, $current],
            'program with a major (smalot)' => [CorFixture::BSBA_SMALOT, [
                'student_id' => '20240003',
                'name' => 'Ana Rose Villanueva M',
                'program' => 'BSBA',
                'program_code' => 'BSBA',
                'academic_year' => '2026-2027',
                'semester' => Semester::First,
                'date_enrolled' => '2026-07-10',
                'subjects' => 9,
                'total_units' => 27.0,
            ]],
            'older layout (smalot)' => [CorFixture::OLDER_SMALOT, [
                'student_id' => '20230002',
                'name' => 'Maria Clara Santos R',
                'program' => 'BSIT',
                'program_code' => 'BSIT',
                'academic_year' => '2025-2026',
                'semester' => Semester::Second,
                'date_enrolled' => '2026-01-07',
                'subjects' => 9,
                'total_units' => 26.0,
            ]],
        ];
    }

    public function test_a_program_with_a_major_keeps_the_major_apart_from_the_code(): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::text(CorFixture::BSBA_SMALOT));

        $this->assertSame(['BSBA', 'Financial Management', 'BSBA'], [$cor->program, $cor->programMajor, $cor->programCode]);
        $this->assertSame(
            ['PMC 302', 'BAC 311', 'PMC 301', 'PMC 303', 'BAC 312', 'BAC 313', 'BAC 314', 'GEC 8', 'GEE 3'],
            array_column($cor->subjects, 'course'),
        );
        // The section as printed, and its year and section code.
        $this->assertSame(['BSBA Financial Management3I'], array_values(array_unique(array_column($cor->subjects, 'section'))));
        $this->assertSame(['3I'], array_values(array_unique(array_column($cor->subjects, 'section_code'))));
    }

    public function test_a_program_without_a_major_has_none(): void
    {
        $this->assertNull((new CorExtractor)->parseText(CorFixture::text(CorFixture::CURRENT_SMALOT))->programMajor);
        $this->assertNull((new CorExtractor)->parseText(CorFixture::text(CorFixture::CURRENT_LAYOUT))->programMajor);
        // The older layout's year level is not a major.
        $older = (new CorExtractor)->parseText(CorFixture::text(CorFixture::OLDER_SMALOT));
        $this->assertSame(['BSIT', null], [$older->program, $older->programMajor]);
        $this->assertSame(['BSIT 2B', '2B'], [$older->subjects[0]['section'], $older->subjects[0]['section_code']]);
    }

    /**
     * The rows exactly as they look with the columns spaced out (the student's COR, pdftotext style).
     */
    public function test_spaced_rows_with_a_major_parse(): void
    {
        $text = "Tagoloan Community College\nStudent ID : 20240003   AY : 2026-2027 1st\nName : Ana Rose Villanueva M   Program : BSBA Financial Management\n"
            ."       Course           Section     Unit          Day                   Time                         Room\n"
            ."PMC 302   BSBA Financial Management3I   3   Mon/Wed   04:00-05:30 PM   TBA\n"
            ."BAC 311   BSBA Financial Management3I   3   Mon/Wed   05:30-07:00 PM   BA Simulation\n"
            ."PMC 301   BSBA Financial Management3I   3   Sat   10:00-01:00 PM   8 - 201\n"
            ."Total Units : 9\n";

        $cor = (new CorExtractor)->parseText($text);

        $this->assertSame(['BSBA', 'Financial Management'], [$cor->program, $cor->programMajor]);
        $this->assertSame([
            'PMC 302 BSBA Financial Management3I mon 16:00-17:30 TBA',
            'PMC 302 BSBA Financial Management3I wed 16:00-17:30 TBA',
            'BAC 311 BSBA Financial Management3I mon 17:30-19:00 BA Simulation',
            'BAC 311 BSBA Financial Management3I wed 17:30-19:00 BA Simulation',
            'PMC 301 BSBA Financial Management3I sat 10:00-13:00 8 - 201',
        ], array_map(fn (array $m) => "{$m['subject']} {$m['section']} {$m['day']} {$m['starts_at']}-{$m['ends_at']} {$m['room_text']}", $cor->meetings()));
        $this->assertSame(9.0, array_sum(array_column($cor->subjects, 'units')));
    }

    /**
     * @param  array{0: string, 1: string}  $expected  section, section code
     */
    #[DataProvider('sections')]
    public function test_a_section_can_carry_a_major(string $row, array $expected): void
    {
        $text = "Tagoloan Community College\nProgram : BSBA\nCourse Section Unit Day\tTime\tRoom\n{$row}\nTotal Units : 3\n";
        $subject = (new CorExtractor)->parseText($text)->subjects[0] ?? null;

        $this->assertSame($expected, [$subject['section'] ?? null, $subject['section_code'] ?? null]);
        $this->assertSame(3.0, $subject['units']);
        $this->assertCount(1, $subject['meetings']);
    }

    /**
     * @return array<string, array{string, array{0: string, 1: string}}>
     */
    public static function sections(): array
    {
        return [
            'code glued to the major' => ['PMC 302 BSBA Financial Management3I 3Sat 04:00-05:30 PM TBA', ['BSBA Financial Management3I', '3I']],
            'one-word major' => ['GEC 1 BSED English2A 3Tue 07:00-10:00 AM NEE 204', ['BSED English2A', '2A']],
            'code after a space' => ['MM 101 BSBA Marketing Management 1B 3Fri 07:00-10:00 AM 8 - 205', ['BSBA Marketing Management 1B', '1B']],
            'a joining word' => ['HRM 1 BSBA Human Resource and Development Management3A 3Sat 07:00-10:00 AM TBA', ['BSBA Human Resource and Development Management3A', '3A']],
            'no major' => ['IT 120 BSIT3B 3Fri 07:00-10:00 AM Online', ['BSIT3B', '3B']],
            'no major, older spacing' => ['IT 112 BSIT 2B 3 THU 04:00 PM 07:00 PM CompLab2', ['BSIT 2B', '2B']],
        ];
    }

    public function test_older_layout_counts_each_course_once(): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::text(CorFixture::OLDER_SMALOT));

        $this->assertSame(
            ['IT 112', 'IT 113', 'IT 114', 'IT 115', 'IT 116', 'PATH FIT 4', 'GEC 4', 'GEE 6', 'GEE 8'],
            array_column($cor->subjects, 'course'),
        );
        $this->assertSame('BSIT 2B', $cor->subjects[0]['section']);
        $this->assertSame(2.0, $cor->subjects[5]['units']);
    }

    public function test_it_extracts_a_real_pdf(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'cor');
        file_put_contents($path, CorFixture::pdf());

        try {
            $cor = (new CorExtractor)->extract($path);
        } finally {
            unlink($path);
        }

        $this->assertSame('20240001', $cor->studentId);
        $this->assertSame('Dela Cruz', $cor->lastName);
        $this->assertSame(Semester::First, $cor->semester);
        $this->assertSame(27.0, $cor->totalUnits);
        $this->assertCount(9, $cor->subjects);
    }

    public function test_a_file_that_is_not_a_pdf_cannot_be_parsed(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'cor');
        file_put_contents($path, '%PDF-1.7 this is not really a PDF');

        try {
            $this->expectException(CorParseException::class);
            (new CorExtractor)->extract($path);
        } finally {
            unlink($path);
        }
    }

    public function test_an_unknown_program_has_no_program_code(): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::tampered('Program : BSIT', 'Program : BSXYZ'));

        $this->assertSame('BSXYZ', $cor->program);
        $this->assertNull($cor->programCode);
    }

    public function test_an_impossible_date_is_not_a_date(): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::tampered('July 08, 2026', 'February 30, 2026'));

        $this->assertNull($cor->dateEnrolled);
    }

    /**
     * @param  array{0: ?string, 1: ?string, 2: ?string}  $expected  first, middle, last
     */
    #[DataProvider('names')]
    public function test_it_guesses_the_name_split(string $printedName, array $expected): void
    {
        $cor = (new CorExtractor)->parseText(CorFixture::tampered('Juan Miguel Dela Cruz S', $printedName));

        $this->assertSame($expected, [$cor->firstName, $cor->middleName, $cor->lastName]);
    }

    /**
     * @return array<string, array{string, array{0: ?string, 1: ?string, 2: ?string}}>
     */
    public static function names(): array
    {
        return [
            'one given name' => ['Jose Rizal M', ['Jose', 'M', 'Rizal']],
            'multi-word particle' => ['Maria Clara De La Cruz A.', ['Maria Clara', 'A', 'De La Cruz']],
            'no middle initial' => ['Ana Santos', ['Ana', null, 'Santos']],
            'suffix stays with the last name' => ['Pedro Reyes Jr. B', ['Pedro', 'B', 'Reyes Jr.']],
        ];
    }
}
