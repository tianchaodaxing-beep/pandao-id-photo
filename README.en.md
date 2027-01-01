# Passport & ID Photo Workshop (pandao-id-photo)

Create passport, visa, and ID photos directly in your web browser with zero server upload. Calibrated locally to official biometric dimensions, with 4×6" 300 DPI print sheet export.

## Features

1. **100% Private / Zero Upload**: Face landmark detection, head-height alignment, background matting, and print tiling run strictly in local browser memory with zero external network requests.
2. **Local Head-Height Calibration + Manual Line Drag**: Over HTTP/HTTPS, locally bundled MediaPipe FaceLandmarker (Apache-2.0) locates chin landmarks and scans crown height to align head height into each country's official millimeter range. When opened directly via `file://` or when auto-detection fails, interactive draggable crown and chin lines let you calibrate accurately by hand.
3. **Official Country Standards**: Covers China MFA 2012, China GA/T 461-2019, US State Dept (`travel.state.gov`), UK GOV.UK (`gov.uk/photos-for-passports`), South Korea MOFA 2018, Schengen ICAO Doc 9303, and Japan MOFA. Under US and UK passport specs, original backgrounds are kept by default for cropping only with clear warnings to retake against a plain wall; clicking any background-replacement control triggers an explicit risk-confirmation modal warning of possible rejection before proceeding.
4. **4×6" 300 DPI Print Sheet**: Exports a standard 1800×1200 px (300 DPI) 4×6" print sheet (8-up for standard sizes, 6-up for US 2×2") with outer crop guides for home photo printers or store photo kiosks.
5. **Plain-Wall Cutout & Touch-Up Brush**: Supports white, light grey, cream, sky blue, dark blue, red, and transparent PNG. Plain solid walls cut out cleanly; cluttered backgrounds or light shirts on light walls require manual brush touch-up or retaking against a plain wall.
6. **10 Languages**: Chinese, English, Korean, Japanese, Spanish, French, German, Russian, Arabic (RTL), and Portuguese.

## How to Run

Start the zero-dependency local server (enables offline local WASM face landmarking with zero external requests):

```bash
node serve.cjs
```

You can also open `index.html` directly via `file://` (WASM auto-detection is disabled by browser `file://` security rules; manual two-line head calibration works directly).

## License

This software is released under the **PANDAO Personal & Non-Commercial License (v1.0)**:
- Free for personal and non-commercial everyday use, no watermarks.
- Commercial use requires a separate written license.
- See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for bundled Apache-2.0 third-party components and open-licensed test photo attributions.

## Contact

For commercial licensing and inquiries: [tianchaodaxing@gmail.com](mailto:tianchaodaxing@gmail.com)
