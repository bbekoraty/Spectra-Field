# Roof close-up route (KMZ for DJI Pilot 2)

Tools → "Roof close-up route". From one overview photo taken straight down, the pilot taps the four corners of a roof
face (eave left, eave right, ridge right, ridge left — seen from the eave looking up); the app sets out the photo
positions and writes a DJI WPML route (`.kmz`) into `Documents/SPECTRA Field/` and into the app's Flight routes.
It works without signal and without signing in. The app never flies the aircraft.

Code: `src/lib/photoMeta.ts` (XMP + EXIF), `src/lib/roofRoute.ts` (geometry, limits, WPML), `src/screens/tools/RoofRouteTool.tsx`.
Tests: `npm test` (`src/lib/roofRoute.test.ts`, with the values of a real Matrice 4T photo).

## Status: NOT flight-tested

Nothing below has been imported into Pilot 2 or flown yet. The tool shows a notice saying so. Before any use over a
customer's house, on the real remote and over open ground:

1. How the overview photo gets from the aircraft's SD card into the app (Pilot 2 album → file picker, or another way).
2. Pilot 2 can import the KMZ from `Documents/SPECTRA Field/`.
3. Pilot 2 shows the route correctly and really commands the lens (zoom lens photo), the zoom (168 mm) and the gimbal.
   The best check of the file format: make a two-point route in Pilot 2 on the M4T with "zoom" and "take photo"
   actions, export it, and compare its `wpmz/waylines.wpml` with ours.

Not confirmed from DJI's documentation (the public WPML reference predates the Matrice 4): the `wpmz` namespace
version (we write 1.0.6), whether `wpml:focalLength` is the 35 mm equivalent on the M4T (we write 168 / 70), which
gimbal pitch range the M4T accepts, and any minimum distance between waypoints (none is documented).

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
- At every point, in order: gimbal → zoom → hold still 1.5 s → photo with the zoom lens.
- Mission: `flyToWaylineMode` safely, `finishAction` goHome, on lost link leave the route and return, 1.5 m/s.
  Matrice 4T: `droneEnumValue` 99 / sub 1, `payloadEnumValue` 89 (DJI Cloud API product list).

## Limits that cannot be switched off

- The camera stays at least 5 m above the roof's highest point ("roof top above the laser spot" is entered by the pilot).
- Travel height (take-off security height and RTH height in the file) at least 2 m above the route.
- No export without a laser reading, without a height above take-off, or with corners in the wrong order.
- Warnings: no RTK fix, photo more than 5° off straight down, photo from another day, more than 150 points.
