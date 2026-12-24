<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ReplacePanoramaPhotoRequest;
use App\Http\Requests\Admin\SavePanoramasRequest;
use App\Http\Requests\Admin\StorePanoramaRequest;
use App\Http\Requests\Admin\UpdatePanoramaRequest;
use App\Http\Requests\Admin\UpdatePanoramaVisibilityRequest;
use App\Models\Panorama;
use App\Services\CampusMap;
use App\Services\PanoramaImages;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Number;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

/**
 * Admin "360° photos": the photo points users can open on the maps. Photos come from php artisan panoramas:import or
 * an upload here; their position (EXIF GPS can be off under trees) and north are fixed on the edit page. A photo is
 * only shown to users once north is set and it is made visible.
 */
class PanoramaController extends Controller
{
    /** A photo further than this from every walkway on its floor stands under "To check". */
    public const CHECK_POSITION_METERS = 10;

    /** The headings of the list that come before the buildings. */
    public const TO_CHECK = 'To check';

    public const HIDDEN = 'Hidden from users';

    /** Two admins uploading at the same moment can pick the same next code; try again this many times. */
    private const CODE_ATTEMPTS = 3;

    public function index(Request $request, CampusMap $campusMap): View
    {
        $photos = Panorama::query()->get()
            ->sortBy('name', SORT_NATURAL | SORT_FLAG_CASE)
            ->map(fn (Panorama $panorama) => $this->listed($panorama, $campusMap))
            ->values();

        return view('admin.panoramas-page', [
            'photos' => $photos,
            // What needs the admin comes first, then what people can't see, then the photos by the building they are near.
            'groups' => $photos->groupBy('group')->sortBy(fn (Collection $photos, string $group) => match ($group) {
                self::TO_CHECK => 0,
                self::HIDDEN => 1,
                default => 2,
            }),
            'hasMap' => $campusMap->campusCenter() !== null,
            'maxBytes' => StorePanoramaRequest::maxBytes(),
            'maxSize' => Number::fileSize(StorePanoramaRequest::maxBytes(), maxPrecision: 0),
            // Set when the whole upload was bigger than php.ini's post_max_size (see bootstrap/app.php).
            'tooLarge' => $request->boolean('too_large') ? StorePanoramaRequest::tooBigMessage() : null,
            // Reuse the key after a failed upload so a retry is still the same request.
            'idempotencyKey' => old('idempotency_key', (string) Str::uuid()),
        ]);
    }

    /**
     * The map editor: every photo on the map, one selected (?photo=pn3) and a floor (?floor=2; the selected photo's by default).
     */
    public function map(Request $request): View
    {
        $points = $this->editorPoints();
        $selected = $points->firstWhere('code', (string) $request->query('photo', '')) ?? $points->first();
        $floor = (int) $request->query('floor', $selected['floor'] ?? 1);

        return view('admin.panoramas-map-page', [
            'points' => $points,
            'selected' => $selected['code'] ?? null,
            'floor' => max(1, min(CampusMap::MAX_FLOORS, $floor)),
            'maxFloors' => CampusMap::MAX_FLOORS,
        ]);
    }

    /**
     * Saves several photos at once (JSON). Every photo is checked first: if one fails, none is saved and the errors are
     * sent back by photo (photos.N.field).
     */
    public function saveAll(SavePanoramasRequest $request): JsonResponse
    {
        $attributes = $request->photoAttributes();
        DB::transaction(function () use ($attributes): void {
            foreach ($attributes as $code => $details) {
                Panorama::query()->where('code', $code)->firstOrFail()->update($details);
            }
        });

        return response()->json(['saved' => array_keys($attributes)]);
    }

    /**
     * Upload one photo. It is placed by its GPS when that is on campus, else in the middle of the campus for the admin
     * to drag into place.
     */
    public function store(StorePanoramaRequest $request, PanoramaImages $images, CampusMap $campusMap): RedirectResponse
    {
        $file = (string) $request->file('photo')->getRealPath();
        $gps = $images->position($file);
        $placed = $gps !== null && $campusMap->isNearCampus($gps['latitude'], $gps['longitude']);
        $position = $placed ? $gps : $campusMap->campusCenter();
        if ($position === null) {
            throw ValidationException::withMessages(['photo' => 'The campus map is empty, so the photo has nowhere to go. Load the map first.']);
        }

        $panorama = $this->createWithNextCode(fn (string $code) => $images->create($file, [
            'code' => $code,
            'name' => $request->filled('name') ? $request->string('name')->trim()->toString() : 'Photo point '.substr($code, strlen(Panorama::CODE_PREFIX)),
            ...$position,
            'floor' => 1,
        ]));

        $redirect = redirect()->route('admin.panoramas.map', ['photo' => $panorama->code])
            ->with('status', "{$panorama->name} was uploaded. Check its position, then set north.");

        return $placed ? $redirect : $redirect->with('warning', $gps === null
            ? 'This photo has no GPS position, so it was put in the middle of the campus. Drag the pin to where it was taken.'
            : 'The GPS position in this photo is not on campus, so it was put in the middle of the campus. Drag the pin to where it was taken.');
    }

    /**
     * A new photo for a photo point (a sharper shot of the same spot): its position, north, name, links and visibility
     * stay. JSON for the map editor and "Replace photos" on the list; a redirect back to the photo for the list's own button.
     */
    public function replacePhoto(ReplacePanoramaPhotoRequest $request, Panorama $panorama, PanoramaImages $images): JsonResponse|RedirectResponse
    {
        $file = (string) $request->file('photo')->getRealPath();
        $width = (int) (getimagesize($file)[0] ?? 0);
        try {
            $images->replace($panorama, $file);
        } catch (RuntimeException) {
            throw ValidationException::withMessages(['photo' => 'This photo could not be read. Choose another JPEG.'])->errorBag('replace');
        }
        $sharpest = min($width, PanoramaImages::HD_WIDTH);
        $message = "{$panorama->name} has its new photo ({$sharpest}×".intdiv($sharpest, 2).'). Its position, north and visibility were kept.';

        if ($request->wantsJson()) {
            return response()->json([
                'code' => $panorama->code,
                'image' => $panorama->imageUrl(),
                'thumb' => $panorama->thumbUrl(),
                'width' => $sharpest,
                'message' => $message,
            ]);
        }

        return self::toPhoto($panorama)->with('status', $message);
    }

    /** The old one-photo edit page: the map editor, with this photo selected. */
    public function edit(Panorama $panorama): RedirectResponse
    {
        return redirect()->route('admin.panoramas.map', ['photo' => $panorama->code], 301);
    }

    /**
     * Every photo point, hidden ones too, for the debug panel on /navigate?debug=1: it lists the photos on the route
     * and why the others are skipped. GET /api/map only has the photos shown to users.
     */
    public function routeDebug(): JsonResponse
    {
        return response()->json(['data' => $this->inCodeOrder(Panorama::query()->get())->map(fn (Panorama $point) => [
            'id' => $point->code,
            'name' => $point->name,
            'floor' => $point->floor,
            'north_offset' => $point->north_offset,
            'is_visible' => $point->is_visible,
            'coord' => [$point->longitude, $point->latitude],
        ])->values()]);
    }

    public function update(UpdatePanoramaRequest $request, Panorama $panorama): RedirectResponse
    {
        $panorama->update($request->panoramaAttributes());

        return redirect()->route('admin.panoramas.index')->with('status', "{$panorama->name} was saved.");
    }

    public function visibility(UpdatePanoramaVisibilityRequest $request, Panorama $panorama): RedirectResponse
    {
        $panorama->update(['is_visible' => $request->boolean('is_visible')]);

        return self::toPhoto($panorama)->with('status', $panorama->is_visible
            ? "{$panorama->name} is now shown to users."
            : "{$panorama->name} is now hidden from users.");
    }

    public function destroy(Panorama $panorama): RedirectResponse
    {
        $panorama->delete();

        return redirect()->route('admin.panoramas.index')->with('status', "{$panorama->name} was deleted.");
    }

    /** Back to the list with this photo open (resources/js/panoramas-list.js reads the #photo-pn3). */
    public static function toPhoto(Panorama $panorama): RedirectResponse
    {
        return redirect()->route('admin.panoramas.index')->withFragment("photo-{$panorama->code}");
    }

    /**
     * A photo as the list shows it: `needs` is what is still wrong with it (or null), `where` says where it is and `group`
     * is the heading it stands under.
     *
     * @return array<string, mixed>
     */
    private function listed(Panorama $panorama, CampusMap $campusMap): array
    {
        $meters = $campusMap->metersToNearestPath($panorama->latitude, $panorama->longitude, $panorama->floor);
        $misplaced = match (true) {
            $meters === null => 'No walkway on this floor',
            $meters > self::CHECK_POSITION_METERS => round($meters).' m from a walkway',
            default => null,
        };
        $needs = $panorama->hasNorth() ? $misplaced : 'North not set';
        $building = $campusMap->nearestBuilding($panorama->latitude, $panorama->longitude);
        $near = $building === null ? 'On the campus' : "Near {$building}";
        $floor = $panorama->floor > 1 ? Number::ordinal($panorama->floor).' floor' : null;

        return [
            ...$this->point($panorama),
            'needs' => $needs,
            'where' => implode(', ', array_filter([$misplaced ?? $near, $floor, $panorama->code])),
            'group' => match (true) {
                $needs !== null => self::TO_CHECK,
                ! $panorama->is_visible => self::HIDDEN,
                default => $near,
            },
            'search' => mb_strtolower(implode(' ', array_filter([$panorama->name, $panorama->code, $near, $floor, $needs, $misplaced, $panorama->is_visible ? 'shown' : 'hidden']))),
        ];
    }

    /**
     * Every photo (hidden ones too) for the map editor.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function editorPoints(): Collection
    {
        return $this->inCodeOrder(Panorama::query()->get())->map(fn (Panorama $panorama) => $this->point($panorama))->values();
    }

    /**
     * Where a photo is, its details and its images, for the scripts of the list and the map editor.
     *
     * @return array<string, mixed>
     */
    private function point(Panorama $panorama): array
    {
        return [
            'code' => $panorama->code,
            'name' => $panorama->name,
            'floor' => $panorama->floor,
            'latitude' => $panorama->latitude,
            'longitude' => $panorama->longitude,
            'north_offset' => $panorama->north_offset,
            'is_visible' => $panorama->is_visible,
            'image' => $panorama->imageUrl(),
            'thumb' => $panorama->thumbUrl(),
        ];
    }

    /**
     * @param  Collection<int, Panorama>  $panoramas
     * @return Collection<int, Panorama>
     */
    private function inCodeOrder(Collection $panoramas): Collection
    {
        return $panoramas->sortBy(fn (Panorama $panorama) => CampusMap::codeNumber($panorama->code))->values();
    }

    /**
     * @param  callable(string): Panorama  $create
     */
    private function createWithNextCode(callable $create): Panorama
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                return $create(Panorama::nextCode());
            } catch (UniqueConstraintViolationException $exception) {
                if ($attempt >= self::CODE_ATTEMPTS) {
                    throw $exception;
                }
            }
        }
    }
}
