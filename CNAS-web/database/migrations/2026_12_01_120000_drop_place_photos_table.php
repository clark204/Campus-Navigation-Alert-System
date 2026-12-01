<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

return new class extends Migration
{
    /** The folder on the public disk that held only the building and room photos. */
    private const FOLDER = 'place-photos';

    /**
     * Building and room photos are gone (the 360° photo points in `panoramas` stay). Their table goes, then their
     * copies in storage/app/public/place-photos; nothing happens when the folder is already missing (or under tests).
     */
    public function up(): void
    {
        Schema::dropIfExists('place_photos');

        // Tests run every migration against the real public disk; they must never delete files on it.
        if (app()->runningUnitTests()) {
            return;
        }

        $disk = Storage::disk('public');
        if ($disk->directoryExists(self::FOLDER)) {
            $disk->deleteDirectory(self::FOLDER);
        }
    }

    /**
     * Brings back the empty table. The deleted photo files can't be brought back.
     */
    public function down(): void
    {
        Schema::create('place_photos', function (Blueprint $table) {
            $table->id();
            $table->morphs('place');
            $table->string('kind', 10);
            $table->string('image_path');
            $table->string('thumb_path');
            $table->unsignedInteger('width');
            $table->unsignedInteger('height');
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });
    }
};
