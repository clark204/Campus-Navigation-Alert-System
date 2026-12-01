<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A section is stored as the COR prints it, and programs with a major print the major in it
     * ("BSBA Human Resource Management3I" is 32 characters), so 30 was too short.
     */
    public function up(): void
    {
        Schema::table('class_schedules', function (Blueprint $table) {
            $table->string('section', 60)->nullable()->change();
        });
    }

    /**
     * Back to 30 characters. Longer sections are cut first so the change can't fail.
     */
    public function down(): void
    {
        DB::table('class_schedules')->whereRaw('length(section) > 30')->update(['section' => DB::raw('substr(section, 1, 30)')]);

        Schema::table('class_schedules', function (Blueprint $table) {
            $table->string('section', 30)->nullable()->change();
        });
    }
};
