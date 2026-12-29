# Fitting room (Angular site)

Live 3D try-on for DUNK VIBES tees. The shopper opens it from a product page (TRY IT ON). The camera picture is
processed on the device. The product's own rigged GLB garment is posed on the tracked body, and the shopper can
change colour and size, capture a picture and add the chosen size to the **existing** bag.

Route: `/try-on?product=<slug>&size=<size>` (component `src/app/fitting-room/fitting-room.ts`).

## How it works

| Part | File | What it does |
|---|---|---|
| Garment assets | `scripts/build-garments.mjs` → `public/garments/*.glb`, `manifest.json` | Builds one GLB per catalogue tee: a parametric tee mesh with front, back, yoke, collar rib, lofted sleeves and rolled hems; an inside surface; atlas UVs; a colour map from the catalogue colour with the DV print placed from the product videos; normal map (seams, twin-needle stitching, rib, folds); roughness map; 4 bones (hips, chest, upperarm_L/R) with skin weights; morph targets `size_step`, `chest_out`, `waist_out`. Passes the Khronos glTF validator (0 errors; 2 warnings because tangents are generated at run time). |
| Product registry | `public/garments/manifest.json`, `src/app/fitting-room/registry.ts` | Product ID, slug, GLB path, cut, colour, sizes, print placement, materials. Per cut: graded measurements S to XXL (cm), rig bind pose and deformation settings. Products without a garment are listed under `unsupported` with the reason. |
| Tracking | `src/app/fitting-room/tracking.ts` | MediaPipe Pose Landmarker (lite), from the bundled `/vision` files, with the person segmentation mask. Tries the GPU first, then the CPU. One Euro smoothing, confidence gating, front/back detection and recovery are in `lib/tryon/rig.ts` (`BodyTracker`). |
| Rig solve | `src/app/fitting-room/garment-rig.ts` | Places the garment at its real size: pixels per metre come from the tracker, calibrated by the shopper's height when their fit profile has one. Chest frame from the shoulders and hips; the lower torso hangs from the chest on a spring (sway); sleeves pivot at the shoulders and point at the elbows. Produces depth-only stand-ins (capsules) for arms, hands, neck and head. |
| Rendering | `src/app/fitting-room/garment-scene.ts` | three.js scene in screen pixels over the camera picture. Jersey material (sheen, knit normals). The stand-ins hide cloth only where the person mask says the arm really is (eroded so gaps between arm and body don't count). Lights follow the room's brightness. A 3D inspector with front, side and back views and drag to turn. |
| Fit | `src/app/fitting-room/fit-engine.ts` | Body estimate: from the saved fit scan or profile when there is one, otherwise a rough camera estimate (always labelled as an estimate, never as a size). Compares it with the chosen size's garment measurements (Tight … Very roomy) and drives the fit morphs. |

## Privacy

- The camera starts only when the shopper presses **Try it on**, after the browser asks for permission.
- The pill at the top always says whether the camera is on ("Camera on · stays on this device" / "Camera off").
- Frames are processed in the browser. Nothing is uploaded, stored or recorded. A captured picture stays in the page until the shopper saves it.
- The camera stops when the shopper leaves the fitting room, presses Stop or hides the tab.
- MediaPipe sends usage counters (no images) to `odml.pa.googleapis.com` and has no switch to turn this off. `src/app/lib/vision.ts` refuses requests to that host, and every MediaPipe load goes through it.

## Adding a product

1. The product must be in the catalogue and its `fit` field must name a modelled cut: `regular`/`classic`/`standard` → regular, `oversized` → oversized.
2. Run `node scripts/build-garments.mjs [api url]` (the default is the live API). It writes `public/garments/<slug>.glb` and updates `manifest.json`.
3. For a correct print position, add the product's colour key to the placements in the script (measured from its video). Otherwise no print is placed.
4. Products with no modelled cut (jeans, hoodies, jackets) show a "Not in the fitting room yet" state that names the asset needed. Another product's garment is never shown in their place.

## Tested

All tests so far are **simulated**: headless desktop Chrome with software (SwiftShader) graphics, and the same browser in a 390×844 phone emulation with an iPhone user agent. A canvas stream showing a rendered 3D human figure at 0°, 45°, 90°, 135° and 180° stands in for the camera. Script: the scratchpad `fitting-e2e.mjs` (not in the repo).

**No real device (iPhone Safari, Android Chrome, desktop Chrome or Edge with a real camera) has been tested.** The phone emulation does not run WebKit, so it says nothing about iOS Safari itself.

Latest run: **44 of 44 checks passed** (22 desktop, 22 phone emulation), against the local Spring Boot API and database:

- Product page shows TRY IT ON and opens `/try-on` with the product and size.
- The camera doesn't start until Try it on is pressed. The privacy pill says Off, then Camera on.
- The body is tracked. The fit readout appears and is labelled as an estimate.
- Turning to 180° is detected as the back view, and turning back as the front again.
- Size change (XXL) updates the URL and the garment measurements. Colour change (navy) loads that product's own garment without restarting the camera (`getUserMedia` called once).
- Capture shows a preview; Retake closes it.
- Signed out, Add to bag goes to login with a return path, and the camera tracks are ended on leaving. After login the shopper returns to the fitting room, and Add to bag adds +1 of navy S through the existing `/api/cart` endpoint (checked against the API before and after).
- A product without a garment shows the unsupported state.
- No requests to any host other than the site and its API. The only POSTs are login (89 B) and add to bag (54 B). No console errors.

Fixed along the way (found by these runs):

- The garment disappeared whenever tracking took longer than half a second per frame. "Lost" now means four tracker runs in a row without a body.
- Back view was never detected (MediaPipe reports the face as visible from behind). Nose depth now decides.
- On phones, the 3D view was stretched when the panel below changed the viewport height. It now resizes with a ResizeObserver, and it follows camera picture size changes too.
- A hole could show through the shirt between the arm and the body. The person mask is now eroded.
- With the arms down the sleeves sat inside the arm. They're now centred on the arm.
- The black tee looked grey: less sheen and a capped light gain.
- The login page was blank (a route input binding bug).
- MediaPipe's usage logging to Google is now blocked.
- The intro card covered the 3D garment.

## Not done or limited (needs follow-up)

- **Real-device testing** on iOS Safari, Android Chrome, desktop Chrome and desktop Edge has not happened.
- **Garment measurements are default grading**, not tech-pack measurements. `manifest.json` says so (`measurementSource`). Replace them with the real spec sheet when you have it.
- **Only tees are modelled.** The catalogue has four regular-fit Essential tees. The oversized cut is built and ready (`tee-oversized.glb`), but there are no oversized products yet. Jeans are not supported in the 3D fitting room.
- **No cloth simulation.** Deformation is linear skinning plus springs (hem sway) plus morph targets for size and body fit. Cloth doesn't collide with the body in the physical sense; body-fit morphs push the cloth out where the estimated body is bigger than the garment.
- **Depth is approximate.** Occlusion uses MediaPipe's 3D landmarks and the person mask; there is no separate depth model. With the arms hanging by the sides, the sleeve can cover the outer edge of a chest print, and a little skin can show at the shoulder caps on broad shoulders.
- **Camera body estimates are rough.** With no fit scan or height in the profile, the chest and waist readouts can be several centimetres out. They are labelled as estimates and never presented as a size. There is no calibration or validation against real measurements yet.
- **Turning round is detected from the face and the nose's depth.** MediaPipe often reports the face as visible from behind, so the nose depth decides. It needs a few tracked frames to flip, which is instant at normal frame rates but about 5 seconds in the software-graphics test browser.
- **Performance** has not been measured on real devices, and no benchmark figures are claimed. On a slow device the tracker runs every other frame and the pixel ratio drops to 1.
- **The rest of the Angular rewrite isn't ported yet:** register, forgot password, checkout, account pages, the fit scan, the wishlist page and admin. Two links in the fitting-room flow point at routes that don't exist yet and land on the not-found page: "Create an account" on the login page and "Do the fit scan" in the fit readout. The live Next.js site is unaffected.
