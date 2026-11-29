<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sharper 360° photos: an 8192×4096 copy when the original is bigger than 4096 (`hd_path`), the original itself kept
 * on the private disk so the copies can be made again (`original_path`), and which version of the copy settings made
 * the copies (`copies_version`, 0 for photos added before; `php artisan panoramas:rebuild-copies` brings them up to date).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('panoramas', function (Blueprint $table) {
            $table->string('hd_path')->nullable()->after('phone_path');
            $table->string('original_path')->nullable()->after('hd_path');
            $table->unsignedTinyInteger('copies_version')->default(0)->after('original_path');
        });
    }

    public function down(): void
    {
        Schema::table('panoramas', function (Blueprint $table) {
            $table->dropColumn(['hd_path', 'original_path', 'copies_version']);
        });
    }
};
