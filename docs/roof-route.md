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

## Limits that cannot be switched off

- The camera stays at least 5 m above the roof's highest point ("roof top above the laser spot" is entered by the pilot).
- Travel height (the take-off security height in the file) at least 2 m above the route. The RTH altitude is set in Pilot 2.
- No export without a laser reading, without a height above take-off, or with corners in the wrong order.
- Warnings: no RTK fix, photo more than 5° off straight down, photo from another day, more than 150 points.
