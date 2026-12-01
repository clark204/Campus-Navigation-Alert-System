<?php

namespace App\Http\Controllers\Admin;

use App\Enums\BuildingType;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateBuildingRequest;
use App\Models\Building;
use App\Services\CampusMap;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

/**
 * Admin "Buildings": the real places on the map with their names. Shapes, floors and type come from the
 * other app (campus.geojson). The campus outline is not a place, so it has no page.
 */
class BuildingController extends Controller
{
    /** Buildings per page on the list. */
    public const PAGE_SIZE = 10;

    public function index(): View
    {
        $buildings = Building::query()
            ->where('type', '!=', BuildingType::Campus)
            ->get()
            ->sortBy(fn (Building $building) => CampusMap::codeNumber($building->code))
            ->values();

        // Every row is in the page: the list searches and pages it in the browser (table-search.js).
        return view('admin.buildings-page', [
            'buildings' => $buildings,
            'total' => $buildings->count(),
        ]);
    }

    public function edit(Building $building): View
    {
        abort_if($building->type === BuildingType::Campus, 404);

        return view('admin.building-edit-page', ['building' => $building]);
    }

    public function update(UpdateBuildingRequest $request, Building $building): RedirectResponse
    {
        abort_if($building->type === BuildingType::Campus, 404);

        $building->update($request->validated());

        return to_route('admin.buildings.index')->with('status', "{$building->name} was saved.");
    }
}
