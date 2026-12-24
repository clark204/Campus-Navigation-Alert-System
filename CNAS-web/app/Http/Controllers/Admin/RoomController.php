<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateRoomRequest;
use App\Models\Room;
use App\Services\CampusMap;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

/**
 * Admin "Rooms": every room on the map under its building, with its name. Codes, buildings, floors, types and
 * positions come from the other app (campus.geojson).
 */
class RoomController extends Controller
{
    public function index(): View
    {
        return view('admin.rooms-page', ['buildings' => $this->rooms()->groupBy('building.code')]);
    }

    public function edit(Room $room): View
    {
        $rooms = $this->rooms();

        return view('admin.room-edit-page', [
            'room' => $room->load('building'),
            'next' => $rooms->get($rooms->search(fn (Room $other): bool => $other->is($room)) + 1),
        ]);
    }

    public function update(UpdateRoomRequest $request, Room $room): RedirectResponse
    {
        $room->update($request->validated());

        // "Save and edit next" goes on to the next room; "Save" goes back to this one in the list, which shows it on the map.
        $next = Room::query()->firstWhere('code', $request->query('next'));
        $to = $next ? to_route('admin.rooms.edit', $next) : to_route('admin.rooms.index')->withFragment("place-{$room->code}");

        return $to->with('status', "{$room->name} was saved.");
    }

    /**
     * Every room in the order of the list: by building, then by floor.
     *
     * @return Collection<int, Room>
     */
    private function rooms(): Collection
    {
        return Room::query()
            ->with('building')
            ->get()
            ->sortBy(fn (Room $room): string => sprintf(
                '%06d-%03d-%06d',
                CampusMap::codeNumber($room->building->code),
                $room->floor,
                CampusMap::codeNumber($room->code),
            ))
            ->values();
    }
}
