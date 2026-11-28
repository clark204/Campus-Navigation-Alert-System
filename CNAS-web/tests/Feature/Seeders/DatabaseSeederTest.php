<?php

namespace Tests\Feature\Seeders;

use App\Enums\UserRole;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DatabaseSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['auth.admin' => [
            'username' => 'campus-admin',
            'email' => 'admin@example.com',
            'password' => 'first-password',
        ]]);
    }

    public function test_outside_a_local_machine_it_adds_only_the_admin_account(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(UserRole::Admin, User::sole()->role);
        $this->assertDatabaseMissing('users', ['email' => 'test@example.com']);
    }

    public function test_a_local_machine_also_gets_the_test_student_once(): void
    {
        $this->app->detectEnvironment(fn () => 'local');

        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(1, User::where('email', 'test@example.com')->count());
    }
}
