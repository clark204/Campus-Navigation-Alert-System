# Campus map data

Read this before touching buildings, paths, stairs, rooms, or the map export and import.

## Decisions
- Since 2026-11-12 the map lives in the database, not in `public/maps/*.geojson` (those files are gone).
- Map data is edited in another app. This site has no map editors: Admin > Map data downloads the whole map as one GeoJSON file, `campus.geojson`, and imports one back. 360° photos stay editable here (see navigation.md).
- Shapes, floors, types and positions come from the other app. An import updates them for codes already on the map, adds new codes, and deletes nothing. Codes missing from the file are kept and listed after the import, so removals made in the other app are not applied yet.
- Admin > Map data (redesigned 2026-12-24) is the real campus map with the three steps beside it: download, edit in JOSM, bring it back. The legend counts each part (`CampusMap::counts()`, also behind the Overview's numbers) and a press shows that part in gold. After an import the steps make room for the result: what changed is gold, and a press on a name goes to its place. Without JavaScript, or when the map can't load, the steps, the import and the result still work. A new kind of part needs its rule in both `counts()` and `PARTS` in `map-data-page.js`.
- Names are edited here, on Admin > Buildings (name, landmark name) and Admin > Rooms (name). An import keeps the names and landmark names of codes already on the map. New codes take the file's names.
- Name limits (2026-11-29): building and room names 60 characters (`Building::NAME_MAX`, `Room::NAME_MAX`), landmark names 40 (`Building::LANDMARK_MAX`, spoken inside a direction). The edit forms show a live "12/60" counter (`partials/char-counter`, `char-counter.js`). Names saved before the limits still show, cut with "…" and the full name in a `title` tooltip, and must be shortened before the next save. An import does not check these limits.
- Paged lists: every server-paged list uses `resources/views/pagination/pages.blade.php` (set as the default in AppServiceProvider). Laravel's own Tailwind view is in vendor/, which Tailwind 4 doesn't scan, so its buttons came out as empty boxes. The assistant usage table pages in JS (`table-search.js`) and draws the same buttons. `resources/views/vendor/pagination/tailwind` and `simple-tailwind` include the same view, so a list that asks for Laravel's view by name gets ours too (the live CSS is built without vendor/: docs/deploy-checklist.md 5a).
- No building or room photos (removed 2026-12-01; the 360° photo points in navigation.md stay). The migration `drop_place_photos_table` drops the old `place_photos` table and deletes `storage/app/public/place-photos`. Old `campus.geojson` files that still carry `photos` import fine: the importer keeps only the properties it knows.
- Admin > Buildings (redesigned 2026-12-24) is the real campus map with a sign on each place, beside the list: names people know first, then the numbered buildings, no pages. A press on a row or on the map turns the place gold and shows what directions say there. The edit page keeps the map; its sign follows what is typed and Listen reads the direction aloud. Saving goes back to that place (`#place-b8`). Only buildings and facilities are named in directions, so an evacuation area has no "Name in directions" field. A sign without room waits until the map is zoomed in, and the map says how many wait. Without the map, search, Edit, QR code and Listen still work; without JavaScript, the list, Edit and QR code do.
- Admin > Rooms (redesigned 2026-12-24) is the same sheet with the rooms under their buildings, no pages and no building filter. A pressed room is a dot in its see-through building; a press on a building on the map shows all its rooms. Both pages share `buildings-page.js` and the `admin/place-*` partials.
- Both edit forms: "Save and edit next" goes down the list (`?next=` in the form's address, because `data-submit-once` turns the button off and its value would not be sent), and leaving with an unsaved name asks first. On Buildings a name that another place has already gets a warning, but can be saved.
- The dark roof edges on the standing map (`roof-edges.js`) keep touching buildings apart. Map data and the Overview show them too.
- 360° photos are not in `campus.geojson`; they have their own upload and import.
- Route calculation stays on the client (the browser, and the mobile app with the same modules). The server only stores and serves the map.
- Scope agreed with the instructor: focus on the IT department. Rooms have an `is_it` flag.
- Students do not know building numbers or stair labels, so each building and path has a `landmark_name` (the name students actually use) for directions.
- Colors: buildings are brick red, the campus and grounds are green. Alarm-affected buildings are drawn at full alarm red with a thick dark edge, because their fill is barely darker than a normal building (about 1.3:1).
- Gates are start points in /navigate. The Vehicle Gate (p15) sits 1.3 m from the Entrance Gate (p1), so it is joined to it on the walk graph (see gotchas). It needs no extra walkway.

## Gotchas
- Path ends within 2 m of another path join it (`SNAP_METERS` in `navigation/graph.js`). Keep a new path at least 2 m from others unless it should connect.
- Entrance dots are dark maroon with a white ring, so they stay visible on brick-red buildings.

## Tables
- `buildings`: code, name, type (campus, building, facility, evacuation), floors, landmark_name, outline (json polygon)
- `paths`: code, name, type (walkway, gate), floor (default 1), landmark_name, line (json)
- `stairs`: code, name, building_id, floors, center lat/lng, outline (json)
- `rooms`: code, name, building_id, floor, type (classroom, lab, office, cr), is_it, door, lat/lng
- `panoramas`: see navigation.md

## Where the code is
- Models: `Building`, `Path`, `Stair`, `Room`
- Read side: `app/Services/CampusMap.php`, served by `GET /api/map` (`Api/MapController`, ETag cached). Front end loads it with `resources/js/map-data.js`.
- Export and import: `app/Services/CampusMapFile.php` (campus.geojson, built from the same payload as the map), `Admin/CampusMapController` (routes `admin.map.*`), page `resources/views/admin/map-data-page.blade.php` (the result: `map-data-report`, the small icons: `map-part-swatch`), `resources/js/map-data-page.js`, `resources/css/map-data.css`
- Import: `app/Services/CampusMapImporter.php`. `importCampus()` takes the sections that `CampusMapFile` splits the file into and keeps existing names; `import()` reads a folder (used by the seeder `CampusMapSeeder` and `php artisan map:import <folder>`, which keeps names unless `--overwrite`).
- Names: `Admin/BuildingController`, `Admin/RoomController` (routes `admin.buildings.*`, `admin.rooms.*`), requests `UpdateBuildingRequest`, `UpdateRoomRequest`, views `admin/buildings-page`, `building-edit-page`, `place-block` (the small block, as high as its floors), `rooms-page`, `room-edit-page`. The map beside Buildings: `js/buildings-page.js`, `css/buildings.css`.
- campus.geojson is one FeatureCollection. Each feature has `properties.kind` (`building`, `path`, `room` or `stair`), so the import knows which section it belongs to. Buildings and paths carry `landmark_name`. Rooms are `entrances` in the map payload.
- `MAX_FLOORS` (10) lives in `CampusMap`.
- Map look: `resources/js/map-style.js` (MapLibre GL). `resources/js/campus-map.js` is the map to move and zoom outside /navigate: the send form, where an alert is, Saved places and the staff's Home (`places-map.js`), and the admin Overview (`overview-map.js`), Map data (`map-data-page.js`) and Buildings (`buildings-page.js`), all three with buildings standing up. `addWalk` in it draws the walk from the Entrance Gate, `addHighlight` turns parts gold (`among`: the places that stay brick while the others fade), `showCampus({ ease: true })` goes back to the whole campus. Use it wherever someone works with a place. The landing page, sign in and registration draw the campus themselves, as a background: landing.md, `resources/js/campus-walk/draw.js`

## Tests
`tests/Feature/Admin/CampusMapFileTest.php`, `BuildingTest.php`, `RoomTest.php`, `tests/Feature/CampusMapImporterTest.php`, `CampusMapModelsTest.php`, `MapApiTest.php`, `tests/js/map-data.test.js`, `map-data-page.test.js`, `buildings-page.test.js`

## Editing in JOSM
JOSM saves `campus.geojson` differently from the export, and the import accepts both (`CampusMapFeatureReader`, `CampusMapCodes`):
- A closed building or stair is saved as a LineString. The first and last points must be the same; it becomes a Polygon. A shape that is not closed is refused, naming the feature.
- Every value is text. `"3"` is 3, `"true"`/`"false"` is a real boolean (`"false"` stays false), and a stair `center` such as `"[124.74,8.54]"` is a point. A value that is not valid is refused, naming the feature.
- Rooms stacked on one spot are one feature with their codes joined by `;` (`r16;r17;r18`). Each listed room must already be on the map; only its position and building change. Its own name, floor, type, door and is_it stay. A new room must be added one at a time.
- A feature drawn without a code is matched by name (ignoring capitals and extra spaces) to an existing feature of the same kind whose code no other feature in the file uses. One match: it keeps that code (redrawn). No match: it gets the next free code for its kind. More than one match: it is added as new and listed first in the result, under "Please check".
- The `generator` key and other extra top-level keys are ignored.
- Names and landmark names on the map are never overwritten. Nothing is deleted.
- The result lists by name, in this order: Please check (possible duplicates), Added, Updated, Redrawn (matched by name) and Not in the file (kept). Empty groups are left out, and a file that changes nothing says "Nothing changed".

Fixture and tests: `tests/Fixtures/josm/campus.geojson`, `tests/Feature/Admin/CampusMapJosmTest.php`.
