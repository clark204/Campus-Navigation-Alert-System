<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * "Sign in with Google" (docs/registration.md): the Google account ID ("sub") linked to a user, and how each sign-in
     * happened in the sign-in history. Only the ID is kept, never Google's name, email or tokens.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('google_id', 64)->nullable()->unique()->after('email_verified_at');
            $table->timestamp('google_linked_at')->nullable()->after('google_id');
        });

        Schema::table('login_activities', function (Blueprint $table) {
            $table->string('method', 10)->default('password')->after('channel'); // App\Enums\LoginMethod
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('login_activities', function (Blueprint $table) {
            $table->dropColumn('method');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['google_id']);
            $table->dropColumn(['google_id', 'google_linked_at']);
        });
    }
};
