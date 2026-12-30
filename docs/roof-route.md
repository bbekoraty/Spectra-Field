# Roof close-up route (KMZ for DJI Pilot 2)

Tools → "Roof close-up route". From one overview photo taken straight down, the pilot taps the four corners of a roof
face (eave left, eave right, ridge right, ridge left — seen from the eave looking up); the app sets out the photo
positions and writes a DJI WPML route (`.kmz`) into `Documents/SPECTRA Field/` and into the app's Flight routes.
It works without signal and without signing in. The app never flies the aircraft.

Code: `src/lib/photoMeta.ts` (XMP + EXIF), `src/lib/roofRoute.ts` (geometry, limits, WPML), `src/screens/tools/RoofRouteTool.tsx`.
Tests: `npm test` (`src/lib/roofRoute.test.ts`, with the values of a real Matrice 4T photo).

## Status: NOT flight-tested

The file format is now taken from DJI Pilot 2 itself; importing our file and flying it has not been tried. The tool
shows a notice saying so. Before any use over a customer's house, on the real remote and over open ground:

1. How the overview photo gets from the aircraft's SD card into the app (Pilot 2 album → file picker, or another way).
2. Pilot 2 can import the KMZ from `Documents/SPECTRA Field/`.
3. Pilot 2 shows the route correctly, and the aircraft really turns, tilts the gimbal, zooms to 168 mm, and saves the
   telephoto photo at every point, where the frames drawn in the app say.

## File format: after a route exported from Pilot 2 (11 Dec 2026)

`Waypoint1.kmz` was made in Pilot 2 on the Matrice 4T (two waypoints; gimbal −90°, zoom, hover 2 s, photo) and
exported. Our writer now produces the same elements under the same parents, no more and no fewer (a test holds the
list). What that file settled:

- namespace `http://www.dji.com/wpmz/1.0.6`; `droneEnumValue` 99 / sub 1; `payloadEnumValue` 89, sub 0.
- `zoom`: `focalLength` 168 with `isUseFocalFactor` 0 — the 35 mm equivalent focal length.
- Pilot 2 adds a `focus` action (area focus, centre half of the frame) before each photo in `waylines.wpml` only.
- `takePhoto` uses the route's global lens setting (`useGlobalPayloadLensIndex` 1); the route's `imageFormat` was
  `visable,ir` (DJI's spelling). We write `visable` alone: the visible camera at the zoom then set, no thermal photo.
  **Still to see on a flight: that the saved photo is the telephoto one.**
- No `gimbalHeadingYawBase` in `gimbalRotate`; in the template every action has `actionId` 0.
- The return height is not in the file: it is the aircraft's own RTH altitude, set in Pilot 2. Our travel height is
  the take-off security height only.
- Lost link: leave the route and return (`executeLostAction` / `goBack`), the same as Pilot 2's default.
- The zip is deflated.

Still not known: the gimbal pitch range the M4T accepts in a route (the tilt option goes to −45°), and any minimum
distance between waypoints (rows are about 1.9 m apart with the 168 mm lens at 15 m).

## What was checked on real M4T files (Nov 2026)

- A straight-down photo is often written with `GimbalRollDegree` 180 and `GimbalYawDegree` ≈ 0 while its top faces
  south: the top of the photo faces yaw + roll (`photoHeading`, the same rule as spectra-frontend).
- Heights in the file are above the ellipsoid (6 m above ground reads −20.8 m). Route heights are written
  `relativeToStartPoint`; roof level above take-off = `RelativeAltitude − (AbsoluteAltitude − LRFTargetAbsAlt)`.
  So the route must be flown from the same take-off spot as the overview photo.
- Two RTK-fix photos of the same panel three days apart differ by about 4 m horizontally and 5 m vertically (the
  D-RTK 3 base was set up again). The route must be made from a photo of the same session; another day gives a warning.
- A zoom-lens photo says `GpsStatus="RTK"` without `RtkFlag`; only `RtkFlag = 50` counts as an RTK fix.
- `DJI_20261116101143_0007_V.JPG` gives roof level +0.835 m and photo top −178.2° (asserted in the tests).

## How the positions are set out

- The four corners are laid onto the horizontal level the laser hit, using the photo's position, heading and tilt.
  A pitched face is not horizontal: corners higher than the laser spot land a little too far out (seen on the test
  panel, whose ridge side looks wider). The margin of 0.3 frame covers this for now.
- Axis u along the eave, v up the slope. Frames overlap 20 %, rows go from the eave to the ridge and turn round at each
  end; frames that do not touch the face are left out. The aircraft faces up the slope, the photo's long side along
  the eave.
- Lens: telephoto 168 mm (15 m → about 3.1 × 2.3 m, 0.38 mm/px) or medium telephoto 70 mm. No digital zoom.
- Gimbal tilt up the slope (0–45°): the aircraft stands back down the slope by distance × sin(tilt).
- At every point, in order: gimbal → zoom → hold still 1.5 s → focus → photo.
- Mission: `flyToWaylineMode` safely, `finishAction` goHome, on lost link leave the route and return, 1.5 m/s.
  Matrice 4T: `droneEnumValue` 99 / sub 1, `payloadEnumValue` 89 (DJI Cloud API product list).

## Roof pitch (a switch, off by default)

Off: the plan is flat. Every shot flies at one height, the laser level plus the distance; the pilot enters how far
the roof's highest point is above the laser spot, and the 5 m limit is measured to that point. On a real slope the
rows near the ridge are then closer than set and their frames smaller: with the ridge 3 m above the laser spot at
15 m the overlap along the eave is gone.

On: the roof is a plane through the laser spot rising at the pitch along v.
- The four corners are laid on that plane (the direction up the slope comes from the corners and the corners from
  the plane, so it is settled in a few rounds). A test rebuilds a 30° face to the millimetre.
- Each row flies at its own height, so the distance to the roof is the same from the eave to the ridge; the frame is
  measured on the roof's surface. The 5 m limit is the shortest distance from the camera to the surface.
- Switching it on sets the gimbal tilt to the pitch (the camera square to the roof, which also keeps the whole frame
  in focus: at 15 m the telephoto lens is sharp to the pixel over only about 0.8–1.5 m of depth, by calculation).
- "Pitch from the photo": if the face is a rectangle, the ridge looks longer than the eave by how much nearer it is;
  the app reads the pitch off that (23° for the test panel) and offers it. A pitch set more than 10° away from it
  gives a warning: set too steep, the eave rows fly lower than they should.

## Preview before export

The route can only be exported from "Preview the flight": the photo from above with every frame, the path and the
current point; a side view along the slope to scale (take-off level, roof from eave to ridge, each row's camera
and its line of sight, travel height); step, slide or play through the points; heights, distance, heading, gimbal
and the warnings once more.

## First flight on the test panel (11 Dec 2026)

- Overview photo picked from the Pilot 2 album (`org_…jpg`) still carries the XMP and the laser: works.
- Close-ups were telephoto, sharp edge to edge (gimbal square to the 25° roof): `imageFormat visable` is right.
- Corners were first tapped on the wrong edges (the short ends): the app read 3° and set the heading along the panel.
  Tapped on eave / ridge it read 21° against the customer's 25°.
- Close-ups were turned a little against the tiles: the eave direction comes from two taps on a whole photo shown
  small; and some courses were cut between photos at 5 m.

## Zoom, heading trim, tile courses, measuring flown photos

- Zoom on the overview photo: two fingers (or the magnifier buttons, or the mouse wheel); one finger pans when
  zoomed in, taps a corner, or drags one (with a crosshair). The page itself no longer zooms (viewport
  `user-scalable=no`), which is what made the grid slide before.
- Heading trim (±10°, 0.1° steps): turns the aircraft and the whole grid clockwise.
- Measure from flown photos: pick close-ups from a flight of this route; the app reads how far the tile joints are
  turned in each (edge directions averaged four-fold at about 800 px; tested on drawn tiles to about 0.1°), takes the
  median, and offers the new trim (old trim + the angle: joints turned clockwise on the photo = the aircraft faced
  too far anticlockwise). A weak or scattered reading is flagged. Then export again; same session, same overview.
- Tile courses (tile length, batten spacing): rows step by whole courses from the eave, two rows overlap by one course
  plus twice the placing error (0.15 m: RTK hover and the corner taps), 0.3 m beyond eave and ridge; course lines are
  drawn on the photo and in the preview, with "courses whole in a photo n/N". A frame too small for that is refused.
  Test panel (8 courses of 42 cm tiles on 33 cm battens, 25°): 15 m → 8 shots, 5 courses a row; 12 m → 15 shots;
  10 m → 20 shots, 0.25 mm/px; 8 m → 48 shots; 5 m is refused.

## Heading: from a reference photo, or by hand

- Lock heading from a reference photo (the main way): one zoomed photo taken over the roof, not aimed. The app reads
  the direction the camera faced from the file (gimbal yaw, 0.1°) and how far the tile joints are turned in the photo,
  adds them, and takes the nearest of the four line directions to what the corners gave. The aircraft and the grid
  turn to it; the trim still adds. A photo more than 10° from the corners is not used (warning).
  Not known yet: how steady the aircraft's compass heading is between the reference photo and the route.
- By hand at the first point (a switch, **not tested**): every waypoint is written with heading mode `manually`; the
  first point has a `rotateYaw` to the planned heading and a 25 s hover for the pilot to turn the aircraft; nothing
  turns it afterwards. From DJI's WPML reference only; whether Pilot 2 and the M4T let the pilot yaw during that
  hover has to be seen in flight. This form adds elements Pilot 2's own export did not have (`rotateYaw`).

## Heights and speeds (why these values)

- 15 m with the 168 mm lens (7× in Pilot 2): 3.1 × 2.3 m per photo, 0.38 mm/px. 10–12 m gives 0.25–0.30 mm/px for
  1.5–2× the shots and a shallower depth of field. The telephoto lens focuses from 3 m.
- 1.5 m/s between points 1.4–2.2 m apart that all end in a stop: more speed gains nothing and swings more.
  3 m/s to the first point (Pilot 2's own default is 15 m/s). Hold still 1.5 s, then focus, then the photo.
- About 7–8 s a point; the 150-point warning is about 20 minutes.

## Limits that cannot be switched off

- The camera stays at least 5 m from the roof: from its highest point in a flat plan (entered by the pilot), from its
  surface with the pitch on.
- Travel height (the take-off security height in the file) at least 2 m above the route. The RTH altitude is set in Pilot 2.
- No export without a laser reading, without a height above take-off, or with corners in the wrong order.
- Warnings: no RTK fix, photo more than 5° off straight down, photo from another day, more than 150 points.

## Wall route (the same writer, flown up and down a wall)

`src/lib/facadeRoute.ts`, screen "Wall close-up route". Two wide-camera photos taken from one hover, the centre of the
screen on the wall's top-left and top-right; the laser spot in each file (LRFTargetLat/Lon/AbsAlt) gives the wall's
line, width, top and the heading that faces it. The order of the two photos does not matter.

Checked on real M4T files (11 Dec 2026, RTK fix, stand points 7–17 m away, aimed up to 45° to the side): the top
corners agreed within about 0.1 m between stand points; laser spots aimed at the bottom corners fell 1–1.3 m in front
of the wall (ground, cars). So the bottom is a height above take-off, not an aimed spot.

- A gable, or any top that is not level: more photos (5 at most) aimed at the apex and at every turn of the top edge.
  The two spots furthest apart give the wall's line; all spots joined left to right are the top edge, and only frames
  with some wall in them are flown. A spot more than 0.5 m off the line is flagged.
- Roof faces that are not rectangles (a hip roof's trapezoid; a hip end, with both ridge corners tapped at the apex)
  were already flown without the frames that miss the face; tests now hold that.
- Settings: lens, distance to the wall (5–40 m), how far anything sticks out in front of the aimed line, margin
  (left, right, top), cover down to, lowest flying height, travel height.
- Fixed: 5 m from whatever sticks out most; no export without an RTK fix in both photos or without the laser; lowest
  flying height never under 2 m; travel height 2 m above the route; both photos from one take-off.
- Rows are flown from the top down. Rows under the lowest flying height are photographed from it with the gimbal
  tilted: one waypoint, several gimbalRotate + takePhoto in its action group. More than 150 points are cut into
  files (`name 1of2` …).
- Not tried in flight: the route itself, several photos in one action group, and how the aircraft holds its place
  close to a wall. The app cannot see trees or wires between take-off and the first point.

## Several faces, battery files, after-flight check (11 Dec 2026, not flight-tested)

- Several faces in one roof route: after a face's four corners, "+" starts the next (up to 6), all on the same
  overview photo and settings. Each face keeps its own heading and gimbal pitch (per-point heading in WPML). Between
  faces the route climbs to the travel height above the last point, crosses there and comes down onto the next face's
  first point, so it never cuts across a ridge. Photo names carry the face: `F2R01P003`. Flying by hand is one face only.
- Split by battery (roof, wall, retake): minutes per battery; 3 min are kept for climbing out, coming back and
  landing. The route is cut into files of even length (≤ 150 points each), never ending on a climb between faces.
  Each file starts with the climb to the travel height, as Pilot 2 flies any route.
- After the flight (`#/t/check`, `src/lib/flightCheck.ts`): the route is read back from its own .kmz (only routes this
  app wrote), the photos are matched to its points by the file suffix in their names if Pilot 2 writes it there,
  otherwise by position (nearest point, clearly nearer than the next, within half the point spacing and 1.5 m) and,
  at a point with several photos, by gimbal pitch. Soft = sharpness (Laplacian variance of the centre 1024 px at half
  size) under half the flight's median; turned = lines more than 2° off the edges. The retake route keeps the chosen
  points and the climbs between faces, with the first flight's names and heights.
- Not known yet: whether Pilot 2 puts the file suffix in the photo names (position matching covers it either way),
  and how long decoding 100+ photos takes on the remote.

## Solar thermal route and pitch measure (17 Dec 2026, not flight-tested)

- Solar thermal route (`#/t/solar`): the roof route with the thermal lens (`LENSES` key `ir`: 640 × 512, 52 mm
  equivalent, as the real M4T file `DJI_20261209102739_0068_T.JPG` gives it: 12.0 mm lens, 1280 × 1024 written from
  the 640 sensor; the pair is named `_T` / `_V`). Same overview photo, four
  corners, faces, battery files and preview. Differences: every point keeps the thermal and the visible photo
  (`imageFormat` / `payloadLensIndex` `visable,ir`, zoom action 24 mm); distance 5–29.5 m, blocked beyond 3 cm per
  pixel (`IR_GSD_MAX_CM`, as SPECTRA's thermal-resolution check); pitch on by default (15°), gimbal square to the
  modules but never above −70° (`IR_MAX_TILT` 20°: SPECTRA's module plan needs photos steeper than −70°); a warning
  when the sun's mirror image in the modules is within 20° of the camera's line of sight at the time of planning.
  Tile rows, heading lock and heading by hand are left out.
- Measure a pitch (`#/t/slope`, and a button under the pitch in both route tools; `src/lib/solarRoute.ts`): two to
  four photos aimed at the surface with the laser. Spot height = camera height + range × sin(gimbal pitch). Two spots:
  the line between them, taken as straight up the slope; three or more: the plane through them. The ± shown assumes
  5 cm on each spot's height. Checked with made-up files only; the range and gimbal values of real photos aimed at a
  sloped surface have not been compared with a known pitch.

## One heading for the whole route, and lines up the slope (17 Dec 2026, not flight-tested)

- `Settings.fix` (0–3 quarter turns from the first face's up-slope direction; off by default: square to the modules matters more,
  and SPECTRA can turn the photos for viewing from the heading in each file): every
  face is flown with the aircraft facing that one way, so photos of both sides of a gable are the same way up. The
  gimbal cannot tilt backwards or sideways, so with one heading every face is photographed straight down (−90°): the
  view is off square by the pitch (15° modules → 15°). Rows still follow each face's slope at the set distance. On a
  face a quarter turn from the heading the frame lies the other way and the grid is laid for that. A face more than
  10° off the heading's square is flagged (`skew`). Off = each face faces up its own slope, gimbal tilted with it.
- `Settings.lines`: `eave` (rows along the eave) or `slope` (lines up and down the slope); the same photos, another
  order. Not offered with tile rows.

## Solar: straight down, one heading (decision of 17 Dec 2026, project doc 61) — not flight-tested

- Solar route defaults: `fix: 1`, `lines: 'eave'`, `module: 2.3`. The aircraft faces along the lines (a quarter turn
  from up the slope), camera straight down, so the frame's long side (640 px) lies across the lines and every photo is
  the same way up. Switching the lines to "up the slope" sets `fix` to 0 for the same reason. Heading lock off =
  square to each face's modules, shown with a note that SPECTRA does not handle those photos yet.
- Spacing is from the thermal frame (lens `ir`), never the wide camera's. Distance is to the modules: flight height =
  roof level from the overview photo's laser + the slope's rise + the set distance.
- Overlap for the thermal lens: 30 % at least, and a module's length + 1.2 m (`MODULE_MARGIN`) when that is more, along
  both directions, so a module is whole in at least one frame; over 80 % the route is refused (`small`: fly further).
  "Whole in two frames" is not done.
- After the flight (`thermalCoverage` in `src/lib/flightCheck.ts`): for a thermal route only the `_T` photos are judged.
  Each one's footprint (position, heading, laser range) shrunk by half a module is laid on the ground the planned
  frames set out to cover the same way; route points with uncovered ground are flown again ("no photo holds a whole
  module"). No module layout is used. The planned frames take the photos' median laser range, because the route file
  does not hold the distance to the modules.
- Not done: flying through with timed shots (hover-and-shoot stays), the site-conditions form.

## Wall route without RTK (25 Dec 2026, not flight-tested)

Photos without an RTK fix still stop the wall route, unless "Fly without RTK" is switched on (the switch shows only
then). With it on: a standing warning, and the camera keeps 8 m (`NO_RTK_CLEARANCE`) from whatever sticks out most
instead of 5 m. Reason: plain GNSS is metres out both where the wall was measured and where the aircraft flies; the
two errors mostly cancel while the flight follows the photos at once, less so later.

## One camera chooser (30 Dec 2026)

The roof and the solar tool show the same chooser: Wide 1x (24 mm, 4032 × 3024, new) · 3x (the 70 mm lens; 70 / 24 =
2.9, shown as Pilot 2 names it) · 7x · Thermal. Choosing Thermal in the roof tool switches to the solar settings
(straight down, one heading, module overlap, 3 cm/px limit) and keeps the photo and the corners; choosing a visible
lens in the solar tool switches back. Wide is not flight-tested as a route lens.
