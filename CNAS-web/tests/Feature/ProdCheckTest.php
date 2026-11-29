<?php

namespace Tests\Feature;

use App\Console\Commands\ProdCheck;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

/**
 * composer run prod-check: the local .env with APP_ENV=production and APP_DEBUG=false, never .env.production (the
 * live database and keys).
 */
class ProdCheckTest extends TestCase
{
    public function test_the_check_uses_the_local_env_with_only_the_environment_and_debug_changed(): void
    {
        $env = "APP_NAME=\"TCC NAV\"\r\nAPP_ENV=local\r\nAPP_DEBUG=true\r\nAPP_URL=http://localhost:8000\r\n  APP_DEBUG = true\r\nDB_DATABASE=cnas\r\n";

        $lines = array_values(array_filter(preg_split('/\R/', ProdCheck::productionEnv($env))));

        $this->assertSame(['APP_NAME="TCC NAV"', 'APP_URL=http://localhost:8000', 'DB_DATABASE=cnas', 'APP_ENV=production', 'APP_DEBUG=false'], $lines);
    }

    public function test_a_check_that_stopped_half_way_is_reported_instead_of_overwritten(): void
    {
        $leftover = base_path('.env.'.ProdCheck::ENV_NAME);
        File::put($leftover, 'APP_ENV=production');
        $this->beforeApplicationDestroyed(fn () => File::delete($leftover));

        $this->artisan('prod-check')
            ->expectsOutputToContain('.env.prod-check already exists')
            ->assertFailed();
    }
}
