# Landing page

Read this before touching the page guests see first (`/`), its header or its footer look.

## Decisions
- Redesigned 2026-12-19 ("Living map", picked from three mockups). Four parts: the campus drawing with "Where are you going?", the walking steps with one 360° photo, the emergency section, the sample class schedule.
- Only the landing page has this look. Login, register, privacy and verify email keep the maroon header and the footer with the photo. The header and footer are still the shared partials (`partials/site-header`, `partials/site-footer`): `landing.css` restyles them under `body.landing`, so their links, forms and `data-*` hooks stay in one place.
- The campus, rooms, distances and steps come from `GET /api/map` and the same modules as /navigate, so a room renamed or moved by the admin changes here too. The trees, the sample schedule and the "Danger near ComLab 4" example are made up.
- The drawing is a small canvas script, not MapLibre, so phones download much less. `campus-map.js` (MapLibre) is still used by the admin dashboard.
- "Directions" and the sample classes open `/navigate?to=<room code>`.
- Animation: the buildings rise and the route draws itself, once for each room picked; the gold line by the steps follows the scroll (CSS only). With reduced motion the finished picture shows at once.
- The emergency alert banner, takeover and sound prompt are never restyled here and stay above everything.

## Gotchas
- Room names used by the page: `POPULAR` and `DANGER_ROOM` in `landing/index.js`, and the sample classes in `land-page.blade.php`. If a room is renamed, its button is left out and its sample class opens /navigate without a room, so update the name.
- The 360° photo is `PHOTO` in `landing/index.js` (a photo code of the live site, with the way it faces). If that code is gone the first photo is shown; with no photos the picture is left out. It downloads only when it is nearly in view.
- If the map can't load, the script sets `data-failed` and the drawing, search and steps are hidden; the headline and the link to /navigate stay. Without JavaScript the same parts are hidden with `@media (scripting: none)`.
- `landing.css` is not in a Tailwind layer, so it wins over the utility classes in the shared header and footer.
- Overpass is loaded only here, from Google's copy at build time (served by our own site): Bunny's comes in two formats and browsers downloaded both.

## Where the code is
- Page: `resources/views/pages/land-page.blade.php`. Look: `resources/css/landing.css`.
- Scripts in `resources/js/landing/`: `index.js` (puts the page together), `campus-data.js` (map to meters, routes, search), `campus-model.js` (the drawing), `room-search.js` (the search box), `look-around.js` (the 360° photo).

## Tests
`tests/js/landing.test.js`, `tests/Feature/GuestPagesTest.php`, `SiteHeaderTest.php`, `SiteFooterTest.php`
