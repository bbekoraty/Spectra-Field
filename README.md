# SPECTRA Field

The field team's companion app for SPECTRA. It does **not** fly the drone: flying stays in DJI Pilot 2 / FlightHub 2.
It runs on DJI RC Pro / RC Plus remotes and on ordinary Android phones (no Google services needed).
Design notes are in spectra-frontend `docs/53-field-app.md`.

**Features (version 0.1)**
- Sign in with the same SPECTRA account. Two-step sign-in is supported. The session stays on the device, so the app opens without signal.
- Projects and assets, as far as the person's SPECTRA access allows.
- Site brief: address, access notes and contact (with Call / Navigate), last inspection, open findings by severity.
- Checklists before and after a flight. They are saved on the device and sent when there is signal.
- Field notes with photos (camera) and GPS position. They are made offline and sent later. Photos are resized to 2048 px.
- Map: the asset outline, notes with a position, and your own position. "Save for offline" keeps the brief and the map
  around the asset (open vector tiles, zoom 10–14+).
- Thai / English.

## Develop

```bash
npm install
cp .env.example .env      # VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY (publishable key only)
npm run dev               # http://localhost:5190
```

## Android app (APK)

- **GitHub:** every push to `main` builds the APK (`.github/workflows/android.yml`). Download it from Actions → the run →
  Artifacts → `spectra-field-apk`. First set the repository variables `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY` (Settings → Secrets and variables → Actions → Variables).
- **On a Mac with Android Studio:** run `npm run android:sync`, then `npm run android:open`, then Run / Build APK.
- **Install on a DJI remote:** copy the APK onto the remote (USB, or download it there). Open it and allow installing
  unknown apps. The build is debug-signed; a release signing key comes later.

## Data

- Reads: `projects`, `v_buildings`, `v_sites`, `v_defects` (RLS: what the person may see).
- Writes: `field_notes`, `field_checklists`, and photos in the `field-notes` storage bucket at
  `<project>/<note>/<n>.jpg`. Only project writers can write. The id is made on the device, so a resend is harmless.
  Migration: spectra-frontend `supabase/migrations/*_field_app.sql`.

If Supabase Auth has CAPTCHA protection turned on, sign-in from the app needs a Turnstile widget for its own address.
This is not built yet.
