<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Guests (no account) answer "I'm safe" / "I need help" on the website (docs/alerts.md): no user_id, the sha256 of
     * a random key kept in their session instead, and a number per alert so the admins see "Guest 1", "Guest 2".
     */
    public function up(): void
    {
        Schema::table('safety_checks', function (Blueprint $table) {
            $table->foreignId('user_id')->nullable()->change();
            $table->char('guest_key', 64)->nullable()->after('user_id');
            $table->unsignedSmallInteger('guest_number')->nullable()->after('guest_key');

            $table->unique(['alert_id', 'guest_key']);
        });
    }

    public function down(): void
    {
        Schema::table('safety_checks', function (Blueprint $table) {
            $table->dropUnique(['alert_id', 'guest_key']);
            $table->dropColumn(['guest_key', 'guest_number']);
        });

        DB::table('safety_checks')->whereNull('user_id')->delete();

        Schema::table('safety_checks', function (Blueprint $table) {
            $table->foreignId('user_id')->nullable(false)->change();
        });
    }
};
