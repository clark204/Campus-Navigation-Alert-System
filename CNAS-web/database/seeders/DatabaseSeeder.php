<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

/**
 * Everything a fresh database needs, and on a local machine only (APP_ENV=local) a test student, test@example.com
 * with the factory password "password". On the server run the named seeders instead (docs/deploy-checklist.md).
 */
class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /** The seeders production needs, in order. None of them adds demo or test data. */
    public const PRODUCTION_SEEDERS = [
        CollegeSeeder::class,
        ProgramSeeder::class,
        AcademicTermSeeder::class,
        AdminSeeder::class,
        CampusMapSeeder::class,
        EmergencyContactSeeder::class,
    ];

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call(self::PRODUCTION_SEEDERS);

        // A known login must never reach a real server, and the factory needs Faker, a dev-only package.
        if (! app()->isLocal() || User::where('email', 'test@example.com')->exists()) {
            return;
        }

        User::factory()->create([
            'first_name' => 'Test',
            'last_name' => 'User',
            'email' => 'test@example.com',
            'program_code' => 'BSIT',
        ]);
    }
}
