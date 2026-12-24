<?php

namespace App\Http\Controllers\Admin;

use App\Enums\BuildingType;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateBuildingRequest;
use App\Models\Building;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

/**
 * Admin "Buildings": the real places on the map with their names. Shapes, floors and type come from the
 * other app (campus.geojson). The campus outline is not a place, so it has no page.
 */
class BuildingController extends Controller
{
    public function index(): View
    {
        return view('admin.buildings-page', ['buildings' => $this->places()]);
    }

    public function edit(Building $building): View
    {
        abort_if($building->type === BuildingType::Campus, 404);

        $places = $this->places();

        return view('admin.building-edit-page', [
            'building' => $building->loadCount('rooms'),
            'next' => $places->get($places->search(fn (Building $place): bool => $place->is($building)) + 1),
            // Directions never say the name of an evacuation area.
            'others' => $places->reject(fn (Building $place): bool => $place->is($building))->map(fn (Building $place): array => [
                'name' => $place->name,
                'spoken' => $place->type === BuildingType::Evacuation ? null : $place->landmark_name,
            ])->values()->toBase(),
        ]);
    }

    public function update(UpdateBuildingRequest $request, Building $building): RedirectResponse
    {
        abort_if($building->type === BuildingType::Campus, 404);

        $building->update($request->validated());

        // "Save and edit next" goes on to the next place; "Save" goes back to this one in the list, which shows it on the map.
        $next = Building::query()->where('type', '!=', BuildingType::Campus)->firstWhere('code', $request->query('next'));
        $to = $next ? to_route('admin.buildings.edit', $next) : to_route('admin.buildings.index')->withFragment("place-{$building->code}");

        return $to->with('status', "{$building->name} was saved.");
    }

    /**
     * Every place in the order of the list: buildings first, and in them the names people know ("Library Building")
     * before the numbered ones ("Building 01").
     *
     * @return Collection<int, Building>
     */
    private function places(): Collection
    {
        $onTheGround = fn (Building $building): int => (int) ($building->type !== BuildingType::Building);
        $numbered = fn (Building $building): int => (int) preg_match('/^Building \d+$/i', $building->name);

        return Building::query()
            ->where('type', '!=', BuildingType::Campus)
            ->get()
            ->sort(fn (Building $a, Building $b): int => $onTheGround($a) <=> $onTheGround($b)
                ?: $numbered($a) <=> $numbered($b)
                ?: strnatcasecmp($a->name, $b->name))
            ->values();
    }
}
