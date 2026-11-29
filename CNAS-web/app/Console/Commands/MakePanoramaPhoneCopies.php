<?php

namespace App\Console\Commands;

use App\Models\Panorama;
use App\Services\PanoramaImages;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use RuntimeException;

#[Signature('panoramas:phone-copies')]
#[Description('Make the 2048×1024 phone copy (for the mobile app) of every 360° photo that has none yet, from its web copy. Safe to run again.')]
class MakePanoramaPhoneCopies extends Command
{
    public function handle(PanoramaImages $images): int
    {
        $made = [];
        foreach (Panorama::query()->whereNull('phone_path')->orderBy('id')->get() as $panorama) {
            try {
                $panorama->update(['phone_path' => $images->makePhoneCopy($panorama)]);
                $made[] = $panorama->code;
            } catch (RuntimeException $exception) {
                $this->warn("Skipped {$panorama->code}: ".rtrim($exception->getMessage(), '.').'.');
            }
        }

        $this->info($made === [] ? 'Phone copies made: none.' : 'Phone copies made: '.implode(', ', $made).'.');

        return self::SUCCESS;
    }
}
