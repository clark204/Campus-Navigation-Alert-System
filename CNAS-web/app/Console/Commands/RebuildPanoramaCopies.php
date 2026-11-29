<?php

namespace App\Console\Commands;

use App\Models\Panorama;
use App\Services\CampusMap;
use App\Services\PanoramaEncoder;
use App\Services\PanoramaImages;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use RuntimeException;

#[Signature('panoramas:rebuild-copies')]
#[Description('Make the web, HD, phone and thumbnail copies of every 360° photo again with the current settings (sharper encoding), keeping positions, north, links and visibility. Safe to run again: photos already up to date are left.')]
class RebuildPanoramaCopies extends Command
{
    public function handle(PanoramaImages $images, PanoramaEncoder $encoder): int
    {
        $photos = Panorama::query()->where('copies_version', '<', PanoramaImages::COPIES_VERSION)->get()
            ->sortBy(fn (Panorama $panorama) => CampusMap::codeNumber($panorama->code))->values();
        $upToDate = Panorama::query()->count() - $photos->count();

        $this->line("Encoder: {$encoder->name()}.");
        if ($photos->isEmpty()) {
            $this->info("Every photo is up to date ({$upToDate}). Nothing to do.");

            return self::SUCCESS;
        }

        $rebuilt = 0;
        $skipped = 0;
        $fromCopies = [];
        foreach ($photos as $index => $panorama) {
            $step = '['.($index + 1).'/'.$photos->count().']';
            try {
                $from = $images->rebuild($panorama);
                $rebuilt++;
                if ($from === 'copy') {
                    $fromCopies[] = $panorama->code;
                }
                $size = $panorama->hd_path !== null ? PanoramaImages::HD_WIDTH.' HD' : 'no HD';
                $this->line("{$step} {$panorama->code}: rebuilt from its ".($from === 'original' ? 'original' : 'own copy')." ({$size}).");
            } catch (RuntimeException $exception) {
                $skipped++;
                $this->warn("{$step} {$panorama->code}: skipped, ".rtrim($exception->getMessage(), '.').'.');
            }
        }

        CampusMap::forgetPayload();
        $this->info("Rebuilt: {$rebuilt}. Already up to date: {$upToDate}. Skipped: {$skipped}.");
        if ($fromCopies !== []) {
            $this->line('These were added before originals were kept, so they got the new encoding but no HD copy: '.implode(', ', $fromCopies).'.');
            $this->line('For full detail, replace their photos with the originals: php artisan panoramas:import <folder> --replace, or "Replace photos" on the admin page.');
        }

        return self::SUCCESS;
    }
}
