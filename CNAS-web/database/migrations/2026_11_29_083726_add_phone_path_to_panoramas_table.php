<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A 2048×1024 copy of each 360° photo for the mobile app (about a third of the 4096 web copy, to spare mobile data).
 * Null for photos added before it existed until `php artisan panoramas:phone-copies` makes theirs; /api/map then
 * sends the web copy for phones.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('panoramas', function (Blueprint $table) {
            $table->string('phone_path')->nullable()->after('thumb_path');
        });
    }

    public function down(): void
    {
        Schema::table('panoramas', function (Blueprint $table) {
            $table->dropColumn('phone_path');
        });
    }
};
