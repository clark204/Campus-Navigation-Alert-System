<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Which app session (Sanctum token) linked the phone to its account. While that session exists, only the same account
 * may relink or delete the phone's push token; once it is gone (sign-out, expiry, password change), the link no longer
 * protects it (DevicePushToken::isOwnedByAnotherSession, deploy-review #33).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('device_push_tokens', function (Blueprint $table) {
            $table->foreignId('personal_access_token_id')->nullable()->after('user_id')
                ->constrained('personal_access_tokens')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('device_push_tokens', function (Blueprint $table) {
            $table->dropConstrainedForeignId('personal_access_token_id');
        });
    }
};
