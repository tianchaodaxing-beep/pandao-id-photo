# Third-Party Notices & License Verifications

This project strictly adheres to open-source compliance standards. Only commercially permissible, locally loaded dependencies are bundled, with zero external CDN requests and zero photo uploads.

## 1. Bundled Third-Party Dependencies

### MediaPipe Tasks Vision (`@mediapipe/tasks-vision` v0.10.18) & `face_landmarker.task`
- **Copyright / Author**: Google LLC (Google AI Edge / MediaPipe)
- **Source**:
  - npm package: `https://www.npmjs.com/package/@mediapipe/tasks-vision` (v0.10.18)
  - Model weights: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`
  - Repository: `https://github.com/google-ai-edge/mediapipe`
- **License**: Apache License 2.0 (full license text bundled at `vendor/mediapipe/LICENSE`)
- **Local files bundled**:
  - `vendor/mediapipe/vision_bundle.mjs`
  - `vendor/mediapipe/wasm/vision_wasm_internal.js`
  - `vendor/mediapipe/wasm/vision_wasm_internal.wasm`
  - `vendor/mediapipe/face_landmarker.task`
- **Usage**: Local in-browser facial landmark detection (chin, forehead, eyes, temples) used solely to compute biometric head height and framing alignment without uploading any user photo.

> Note: Background cutout is implemented purely with local Canvas YCbCr border-connected flood-fill + gradient barrier + manual brush in `engine.js`. No third-party matting neural network weights (such as MODNet or RMBG) are bundled.

## 2. Explicitly Excluded Incompatible Packages (Compliance Guard)

The following libraries were audited and strictly **excluded** from this project due to restrictive licensing:
- `briaai/RMBG-1.4`: Excluded (Non-commercial license).
- `imgly/background-removal-js`: Excluded (AGPL-3.0).
- `alam00000/bentopdf`: Excluded (AGPL-3.0).
- `lxfater/inpaint-web`: Excluded (GPL-3.0).

## 3. Open-Licensed Real Human Verification Photographs (Acceptance Testing Only)

All real-human verification tests used publicly usable, explicitly open-licensed photographs from Wikimedia Commons (not bundled as app UI assets):

| # | Test Scenario | Wikimedia Commons File | Author / Credit | License | Source URL |
|---|---|---|---|---|---|
| 1 | 素墙标准正面 (Plain wall) | `File:BH112424 Brian Higbee Portrait 0018.jpg` | Briandouglashigbee | CC0 1.0 | https://commons.wikimedia.org/wiki/File:BH112424_Brian_Higbee_Portrait_0018.jpg |
| 2 | 杂背景室外 (Cluttered outdoor) | `File:Ben Cardin Capitol Portrait - Cropped.jpg` | Official U.S. Senate photo by Rosa Pineda | Public domain (PD-USGov) | https://commons.wikimedia.org/wiki/File:Ben_Cardin_Capitol_Portrait_-_Cropped.jpg |
| 3 | 长发＋戴眼镜＋杂背景 (Long hair + glasses) | `File:Katie Porter, official portrait, 116th Congress.jpg` | United States Congress | Public domain (PD-USGov) | https://commons.wikimedia.org/wiki/File:Katie_Porter,_official_portrait,_116th_Congress.jpg |
| 4 | 浅色衣服＋浅墙 (White shirt on light wall) | `File:Cláudio Conde portrait in a white shirt.jpg` | Claudio Conde | CC0 1.0 | https://commons.wikimedia.org/wiki/File:Cl%C3%A1udio_Conde_portrait_in_a_white_shirt.jpg |
| 5 | 深肤色素墙 (Dark skin, plain grey wall) | `File:Rep. Gabe Amo official portrait, 118th Congress.jpg` | U.S. House of Representatives | Public domain (PD-USGov) | https://commons.wikimedia.org/wiki/File:Rep._Gabe_Amo_official_portrait,_118th_Congress.jpg |
| 6 | 戴眼镜素墙 (Glasses, plain grey wall) | `File:Rep. Becca Balint - 118th Congress.jpg` | U.S. House of Representatives | Public domain (PD-USGov) | https://commons.wikimedia.org/wiki/File:Rep._Becca_Balint_-_118th_Congress.jpg |

## 4. Official Biometric Standards Referenced (Verified 2027-01-01)

- **China Passport / Visa**: Ministry of Foreign Affairs & National Immigration Administration (2012 Standard: 33×48mm, head height 28–33mm, top margin 3–5mm)
- **China National ID**: Ministry of Public Security GA/T 461-2019 (26×32mm, head height 20–22mm)
- **US Passport / Visa**: US Department of State `https://travel.state.gov/content/travel/en/passports/how-apply/photos.html` (2×2 in / 50.8×50.8mm, head 1–1⅜ in / 25.4–35mm, eyes 1⅛–1⅜ in / 28.5–35mm from bottom, no glasses; search snippet states "Do not change your photo using computer software, phone apps or filters." Note: direct headless Chromium access on 2027-01-02 returned HTTP 403 Cloudflare challenge, so the app adopts the conservative plain-wall retake warning + risk-confirmation modal).
- **UK Passport**: HM Passport Office `https://www.gov.uk/photos-for-passports` & `https://www.gov.uk/photos-for-passports/print` (verified HTTP 200 on 2027-01-02: 35×45mm, crown to chin 29–34mm, "unaltered by computer software", digital: "plain light-coloured background", printed: "plain cream or light grey background").
- **South Korea Passport**: Ministry of Foreign Affairs (MOFA) 여권사진 규격 (35×45mm, head 32–36mm)
- **Schengen Visa / EU Passport**: ICAO Doc 9303 Part 8 (35×45mm, head 32–36mm)
- **Japan Passport**: Ministry of Foreign Affairs of Japan (35×45mm, head 34±2mm, top margin 4±2mm)
