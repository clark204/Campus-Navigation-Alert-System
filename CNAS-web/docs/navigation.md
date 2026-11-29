# Live navigation and panoramas

Read this before touching /navigate, routing, voice, tracking, or the 360 photos.

## Decisions
- Goal: Google Maps-style walking navigation with a moving dot and voice guidance.
- GPS is unreliable at TCC (tree canopy and roofs, 10 to 30 m error). Never trust raw GPS alone for routing.
- Clark's test phone has no compass. Navigation must still work without one.
- Phones cannot detect floor changes. For upper-floor rooms the destination pin goes on the stairs first, then moves to the room after the user goes up.
- Directions use names students know (`landmark_name`), never codes like "Building 04" or "NEE Stair A".
- If the user walks a different way, the route is redrawn.
- Voice uses the Web Speech API. On iPhone it must be unlocked by a tap (Start button).
- Voice directions are OFF by default (`constants.js` `VOICE_DIRECTIONS_DEFAULT`, shared with the app). The setting is `cnas.nav.voice` in localStorage (`storage.js` `voiceDirectionsOn` / `setVoiceDirections`; the old `cnas.nav.muted` key is removed so every browser starts off). Switch: `partials/voice-directions` + `resources/js/voice-directions.js`, in portal Settings → Navigation for students and faculty, and in the /navigate planning panel for guests and admins.
- Each trip starts from the setting (`Voice.startTrip`, called in `beginNavigation`); the mute button only changes the trip under way. The route to safety passes `voiceAlwaysOn`, so it always speaks.
- No WebXR AR (test phone is not ARCore-supported). Street View-style 360 photos are used instead.

## Heading and "what's in front of me" (built 2026-11-27, web and app alike)
- Heading, best source first (`heading.js` `createHeading().resolve`): compass (only when the phone has one and says it is accurate; smoothed on the unit vector, so 359°/1° average to 0°) → walking direction (`gps.js`, carries `at`) → "I'm facing…" → start door (`tracker.startFacing`). "I'm facing…" beats the door and any walking direction measured before the tap; a newer walking direction or the compass replaces it. Everything except the compass works on Clark's compass-less phone.
- Compass: web listens to `deviceorientationabsolute` (Android Chrome) or iOS `webkitCompassHeading` (accuracy ≤ 25°; permission asked in the Start tap with the motion one). App: `location.ts` `watchCompass` (`watchHeadingAsync`, level ≥ 2). Android only reports when the heading moves ~2°, so the app's compass never goes stale (`keepMs: Infinity`); the web's goes stale after 3 s.
- "Which way am I facing?" (button in the sheet; also offered when the heading is unknown with "Walk a few steps or tap the building in front of you"): the next map tap on a building (`ahead.js` `buildingAt`, 8 m slack) sets the heading from the dot to that building's middle. Web: `mapTapAction` returns `'facing'` first.
- Map up: "Facing up" (default while walking) / "North up", remembered (`cnas.nav.mapUp`: localStorage on web, AsyncStorage in the app; default `MAP_UP_DEFAULT` in `constants.js`). Facing up only turns the map when the heading is known; the dot sits 15% of the free height below the middle. The needle button shows north and goes back to North up. Browsing never turns with the person (the web keeps its tilted campus overview until the needle is tapped).
- In front (`ahead.js` `buildingInFront`): nearest building whose middle is within ±30° of the heading, or that the heading's line runs into, with some part within 80 m; not the one the person stands in; ground floor only. Names: landmark name, else name, never the code (`buildingName`). Lit gold on the map, chip "In front of you: Library".
- "Your destination is ahead / on your left / on your right / behind you" (`sideFor`, ±45°; "The stairs are …" on a leg that ends at stairs), and an arrow at the screen edge when the leg's end is off screen.
- Turn around (`createFacingCheck`): facing more than 135° from the way the route goes 5 m ahead, cleared under 90°. Only for compass, tap and door headings; walking the wrong way stays the tracker's own GPS warning. Said once per start (voice only when Voice directions is on), not for the door (the opening line already says "Turn around").
- Instructions (`instructions.js` `addFaces`): at the start and after each ground-floor turn, the building ahead along the next stretch becomes `maneuver.face`; it is added to what is said there ("Turn left now. Face the Library, then walk straight 40 meters") and shown instead of "Then: …" for the first 15 m of the stretch (`stretchFace`). The on-screen `text` is unchanged.
- Debug (web `?debug=1`, app dev builds): heading source shown, compass status, "heading from" to force one source (auto, compass, gps, manual, door, none), and "fake compass" (reads the route's direction with jitter) to check the walk with and without a compass.
- Performance: the heading is looked at every 200 ms (app 250 ms) and the screen only updates when it moved 2° or more. App: the map turns on the UI thread (`zoomable-map.tsx` pivot transform: camera point, screen point, scale, rotation); names stay upright and are spaced for any turn (`rotatable`).

## Beta note (built 2026-11-28)
- "Beta: directions may be off by a few meters under trees." (`DirectionsBetaNote::TEXT`) while the admin has it on (Settings → Directions, settings.md). On by default.
- Web: `pages/navigate-page` under "Where to?" (`data-beta-note`, `@inject` of `DirectionsBetaNote`; server-rendered, no JS).
- App: `GET /api/map` sends `meta.beta_note` (the text, or null when off), so it rides along with the map's ETag and offline copy (`campus-map.ts` `betaNote`). `BetaNote` in `components/navigation/plan-panels.tsx`, on the "Where do you want to go?" card and the route card. A copy saved before this shows nothing until the next download.

## Where the code is
All in `resources/js/navigation/`, page `resources/views/pages/navigate-page.blade.php` (route `/navigate`):
- `graph.js`: builds the walk graph from paths, doors, and stairs. A path end within 2 m of another path joins it at the closest point on that path (splitting the segment), not at its nearest vertex. Joining at a vertex moved Main Walkway's start 1.5 m along the Entrance Gate and the route slanted off the drawn walkway.
- `router.js`: shortest path
- `legs.js`, `instructions.js`: turn-by-turn steps and floor changes
- `position.js`, `gps.js`, `motion.js`, `steps.js`: where the user is
- `tracker.js`: progress along the route, re-routing
- `heading.js`, `ahead.js`: which way the person faces, the building in front, destination side, turn around
- `voice.js`, `wakelock.js`, `focus.js`, `storage.js`
- `evacuation.js`: safe route during an alert (see alerts.md)
- `simulate.js`: fake a walk for testing without going to campus
- `saved-places.js`: "Save" next to "Where to?" (signed in, room destinations); Start adds the room to Recent (see portal.md)
- `main.js`: wires it all to the MapLibre map; has a debug panel
Packages: MapLibre GL and single Turf modules (along, bearing, distance, length, nearest-point-on-line). Do not add the full Turf bundle.

## Mobile app (CNAS-mobile)
- The app imports these modules straight from this folder (its `metro.config.js`, alias `@nav/`), so it gives the same routes and directions. Shared: `ahead`, `constants`, `evacuation`, `geo`, `heading`, `gps`, `graph`, `instructions`, `legs`, `motion`, `position`, `route-panoramas`, `router`, `simulate`, `steps`, `storage`, `street-view`, `tracker`, `voice`, plus `resources/js/photo-links.js` and `panoramas.js` (alias `@webjs/`; Metro watches all of `resources/js`). Only `main.js` (and the other page scripts) may touch the DOM or MapLibre.
- Those modules import only each other and single Turf modules. `METERS_PER_FLOOR` lives in `navigation/constants.js` for that reason (`map-style.js` re-exports it). `tests/js/navigation-shared.test.js` fails when a shared module imports anything else or needs a DOM to load.
- The app ports `main.js`'s session (texts, reroute, manual mode, legs) to `CNAS-mobile/src/lib/navigation/session.ts`. Change both when the behaviour changes.

## QR codes (the "QR code" button on Admin > Rooms and Buildings)
- Decision (Clark, 2026-11-23): no separate QR page. Each row on Rooms and Buildings has a "QR code" button beside Edit that opens that place's card, with Print and Download PNG. Keep it that simple.
- A code holds `<APP_URL>/navigate?from=<place id>`. /navigate (`main.js` `preset(startSelect, params.get('from'))`) and the app's Scan QR (`CNAS-mobile/src/lib/navigation/places.ts` `readQr`) both start from that place. A phone camera opens the link in the browser.
- Place ids are the walk graph's (`graph.js` `listPlaces`): a room's code is its door. A building has no place of its own. Like the router, which goes to a building's nearest ground-floor door, a building's code starts at one of its ground-floor rooms' doors. With several doors the page asks "Which door will you post it at?" and preselects the main entrance: the door `findRoute` reaches first from the Entrance Gate, the default start (`resources/js/main-entrance.js`, same shared modules).
- No code yet, explained on the page instead of a card: an upstairs room whose building has no stairs reaching that floor (`addRooms` leaves it unreachable), and a building with no ground-floor room. Admins never type codes.
- Gates have no list to hang a button on, so they have no code; /navigate already starts at the Entrance Gate.
- The link is built from `config('app.url')`, not the request, so a code printed from a laptop on localhost still opens the real site. The page warns when APP_URL isn't a public https address.
- Server: `App\Services\PlaceQrCodes` (`forRoom`, `entrances`, URL, SVG), `PlaceQrCode`, `Admin\QrCodeController` (routes `admin.rooms.qr`, `admin.buildings.qr`). View `admin/qr-code-page` (standalone, prints only the card). JS `resources/js/qr-print.js` (Print, door picker, "Download PNG" drawn on a canvas from the card's SVG and logos).
- QR package: `chillerlan/php-qrcode` (v5). Maintained, MIT, writes SVG itself, one small dependency of its own. Error correction M. No external QR service.
- The card is 95 × 90 mm with a dashed cut line, logos `public/logo/nav-logo.svg` and `public/logo/tcc-seal.png` (copied from the app). Print at 100%.
- Gotcha: `composer install` couldn't write its download zip into `vendor/composer` on Clark's PC ("Permission denied"); `composer install --prefer-source` worked.
- Tests: `tests/Feature/Admin/QrCodeTest.php`, `tests/js/qr-code.test.js`.
- **Scan QR code on /navigate** (built 2026-11-26, so iPhone users, who can't install the app, can scan too): a button under the pickers opens the back camera full screen in a modal `<dialog>`. A door code fills in the starting point (and `?to=` the destination) in place, without reloading; focus then goes to the destination when it is empty. Codes that aren't CNAS places say so and scanning goes on. `navigation/qr.js` `readPlaceCode` (same rules as the app's `readQr`: only the query counts, so a code printed from localhost still works) and `navigation/qr-scanner.js` (page only). The browser's `BarcodeDetector` reads where it exists (Android Chrome); elsewhere `jsqr` (npm, approved 2026-11-26) reads canvas frames and is a separate chunk, downloaded only when the scanner opens. The camera stops on Cancel, Esc, a found code, or when the page is hidden. Needs https (the message says so otherwise). Tests: `tests/js/qr-scan.test.js`.

## Panoramas (360 photos)
- Shot about every 3 m along walkways, named p1, p2, ... Admin places each one on the map.
- Table `panoramas`: code, name, lat/lng, floor, north_offset, is_visible, image_path, thumb_path
- Server: `Panorama` model, `PanoramaImages`, `PanoramaImporter`, `Admin/PanoramaController`, command `ImportPanoramas`
- Admin JS: `panoramas*.js`, `panorama-*.js`, `photo-links.js`
- Viewer: `navigation/street-view.js`, `navigation/route-panoramas.js` (Photo Sphere Viewer)
- Street view mode has no camera markers: users tap a highlighted walkway, like Google Maps. A photo more than 8 m from every walkway lights nothing, so it can only be reached from the route or from another photo's arrows.
- Only walkways with photos light up: the stretch between neighbouring photos, when the walk between them is at most 30 m (`JOIN_METERS`), round corners too. Nothing lights past the last photo or on a side walkway without photos. A photo with no neighbour lights 5 m each way (`ALONE_METERS`). The walks come from `photoWalks` in `photo-links.js`, the same ones the viewer's arrows use.
- Gotcha: the highlights are laid on the paths as drawn (`paths` from `/api/map`), not on the graph's edges. Joining paths moves their ends by up to 2 m in the graph, which put the highlight beside the walkway.
- Gotcha (admin "Edit on map", `panorama-map-editor.js`): never assign `className` to a pin that is already on the map. It removes MapLibre's marker classes and every pin after the first is drawn in the wrong place. Toggle single classes instead.
- Status 2026-11-14: only p1 to p10 exist (main walkway from the Entrance Gate).
- The viewer itself is `panorama-viewer.js` (`loadViewer`), used by `/navigate` (`panorama-map.js`), the admin list preview and the app's page. A first photo that can't be downloaded rejects `loadViewer` (PSV `panorama-error` before `ready`), so the viewer says it failed instead of loading forever.
- Phone copies (2026-11-29): each photo also gets a 2048×1024 copy (`phone_path`, about a third of the 4096 web copy) for the mobile app, made on upload and import. `php artisan panoramas:phone-copies` makes them for photos added before; run it once after deploying. `/api/map` sends `phone` (the web copy while there is none).

## Street view in the mobile app (2026-11-29)
- Same rules as /navigate: the app imports `street-view.js`, `route-panoramas.js`, `photo-links.js` and `panoramas.js` (see Mobile app above). Map tab: "Street view" button, lit walkways, tap opens the nearest photo. Navigate: photo row on the route card, "See this spot" while walking, "Next spot" in the viewer.
- The 360° view is this site's bare page `/app/photo-viewer` (`pages/photo-viewer-page`, `photo-viewer-embed.js`) in a WebView (react-native-webview). The app draws the pill, menu, close, map, sheet, directions and "Next spot" itself and talks to the page with messages (`photo-viewer-bridge.js`: `open`/`show`/`route` in, `ready`/`shown`/`node`/`failed`/`view` out). The page is public and `noindex`; it needs `npm run build` like the rest.
- Security decision (2026-11-29, final review): anyone can open or frame the page and post to it, so the photos (names, images, arrows) never come from a message. The page loads them itself from `/api/map` (`viewerNodes`, names escaped by `tourNodes`), and a message can only pick a known photo id, bearings and next ids; everything else is dropped. Window `message` events count only from the frame the page is in (the web preview's iframe); the phone's WebView calls `window.cnasPhotoViewer.receive` directly. Don't add fields that carry HTML or URLs to the protocol.
- The map link on the page is root-relative (`/api/map`): a phone reaching a dev PC by its LAN address can't reach APP_URL's localhost.
- The app gives up after 15 s without `ready` or 75 s without the first photo, and when the WebView's renderer dies, so there is always Retry; a later photo that fails (Next spot, an arrow) reports `failed` too.
- Mobile data: the app shows the phone copies, and only the next photo on the route is loaded ahead (`next` in the messages; nothing off a route). The web keeps `preload: true`.
- Sharp photo (2026-11-29): the 2048 phone copy looks soft on a phone (each view is a slice of the 360°), so once a photo is in view the page downloads its web copy (`data.full` from `viewerNodes`) and swaps it in without moving the view (`photo-sharpen.js`, wired in `panorama-viewer.js`). Only the photo in view; the next-spot preload stays phone-only. A failed download, one slower than 30 s, Data Saver or 2G keeps the phone copy with no error; moving to another photo stops it. The swap uses PSV internals (`adapter.loadTexture`, `renderer.setTexture`/`setPanoramaPose`) instead of `setPanorama`, which would show an error overlay on failure and abort the next-spot preload: recheck them when upgrading Photo Sphere Viewer. /navigate on the web already shows the web copies, so it doesn't sharpen.
- Tests: `tests/js/photo-viewer-bridge.test.js`, `tests/Feature/PhotoViewerPageTest.php`, `tests/Feature/PanoramaPhoneCopiesTest.php`.

## Street view screen (built 2026-11-29, web and app alike, like Google Maps' street view)
- Phones (web under 768 px, and always in the app): the photo on the top 55%, the campus map below (45%) with a small collapsible sheet under it (place name, "Photo taken <month year>", Share, the route's instruction and "Next spot"). The expand button (photo, bottom right) gives the photo the whole screen; the map and sheet come back on a second tap. Web from 768 px: the photo fills the screen; a round 180 px mini-map at the top right grows into a bigger panel on a tap (a tap off the lit walkways or the corner button shrinks it); +/- zoom at the bottom right; the instruction card under the pill and "Next spot" at the bottom.
- Both: a pill at the top left with the place name and month; ⋮ (Share link to this spot, Report a problem with this photo) and ✕ at the top right, round, dark, see-through.
- Place name: `street-view.js` `photoPlaceName`, the nearest building with a name students know (ahead.js `namedBuildings`, landmark name first, no distance limit), else "Photo point N" (the number in the code). Month: `panoramas.js` `takenLabel` from `/api/map`'s `taken` (the photo's `created_at` date; there is no EXIF date column).
- The map: /navigate's own style (web: a second MapLibre map from `mapStyle`, room dots hidden; app: `ZoomableMap`, `components/street-view/viewer-map.tsx`), north up, centred on the photo, lit walkways from the same `streetViewCoverage`, a blue dot and a view cone. A tap on a lit walkway opens the nearest photo there (`photoAtTap`, `TAP_PIXELS`), facing the route on a route, else along the walkway the way closer to where the photo looks now. While there is a route: the route line (ground part) and the destination pin.
- The cone: `panoramas.js` `viewCone(yaw, fov)`, shared by web and app. The viewer turns each photo by its stored north offset (`poseHeading` in `tourNodes`), so the yaw it reports is already "north offset + the photo's own yaw" as a compass bearing; adding the offset again would double it. Width = the viewer's horizontal field of view, kept 20°–120°. `loadViewer` reports `onView({ yaw, fov })` at most once a frame; the app gets it as the bridge's `view` message (`photo-viewer-bridge.js` `viewMessage`, tenths of a degree) and turns the cone on the UI thread.
- Ground arrows: white chevrons lying on the ground with a soft shadow (`resources/css/street-view.css`, `.street-view-chevron`), 60 px. The maroon route arrow stays. With reduce motion, walking to the next photo has no turn or fade, and the map jumps instead of easing.
- Share: `photoShareUrl` → `/navigate?photo=<id>&look=<deg>`; /navigate opens it at the end of `init` (`sharedPhoto`), only when the photo is shown to users. Web: `navigator.share`, else the clipboard; app: React Native `Share`.
- Report: Help & contact with topic Map and the message started (`photoReportText`). Web: `data-report-url` on /navigate (the portal's help page, or the landing page `#feedback` form for guests), opened in a new tab so navigation goes on. App: the portal Help screen (signed in) or the website's footer form (guests). Admins get no Report: they manage the photos.
- Loading, "Couldn't load the photo" + Retry (web: `createViewerSession().retry()`), Esc (closes the menu first) and the app's Android back (closes the menu first, then the viewer) are kept.
- Gotcha: MapLibre's CSS makes its container `position: relative`, so the street view map's container is `h-full w-full`, not `absolute inset-0` (that collapsed to 0 px).

## Testing
- JS tests: `npm run test:js` (`tests/js/navigation.test.js`, `facing.test.js`, `street-view.test.js`, `route-panoramas.test.js`, `focus-motion.test.js`, `panoramas.test.js`, `photo-viewer-bridge.test.js`)
- Gotcha (app): `ZoomableMap`'s tap gesture keeps the callback it was made with, so `onTap` is read from a ref; without it, turning taps on later (pick mode) did nothing.
- Browser check: the page sets `root.navMap` (the MapLibre map) only with `?debug=1`, so a CDP script can find buildings on screen.
- Motion sensors and voice need HTTPS on a real phone (use a tunnel) and `npm run build`.
