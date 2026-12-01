<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateRoomRequest;
use App\Models\Building;
use App\Models\Room;
use App\Services\CampusMap;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/**
 * Admin "Rooms": every room on the map, filterable by building, with its name. Codes, buildings, floors,
 * types and positions come from the other app (campus.geojson).
 */
class RoomController extends Controller
{
    /** Rooms per page on the list. */
    public const PAGE_SIZE = 10;

    public function index(Request $request): View
    {
        $building = (string) $request->query('building', '');

        $all = Room::query()
            ->with('building')
            ->get()
            ->sortBy(fn (Room $room) => sprintf(
                '%06d-%03d-%06d',
                CampusMap::codeNumber($room->building->code),
                $room->floor,
                CampusMap::codeNumber($room->code),
            ))
            ->values();

        // The building filter is a page link (?building=b8); the search runs in the browser over the rows it returns.
        $rooms = $all->filter(fn (Room $room) => $building === '' || $room->building->code === $building)->values();

        return view('admin.rooms-page', [
            'rooms' => $rooms,
            'total' => $all->count(),
            // Only buildings with rooms get a filter chip, each with its room count.
            'buildings' => Building::query()
                ->has('rooms')
                ->withCount('rooms')
                ->get()
                ->sortBy(fn (Building $place) => CampusMap::codeNumber($place->code))
                ->values(),
            'selectedBuilding' => $building,
        ]);
    }

    public function edit(Room $room): View
    {
        return view('admin.room-edit-page', ['room' => $room->load('building')]);
    }

    public function update(UpdateRoomRequest $request, Room $room): RedirectResponse
    {
        $room->update($request->validated());

        return to_route('admin.rooms.index')->with('status', "{$room->name} was saved.");
    }
}
