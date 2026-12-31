# L1.0b latency spike recording

This page measures camera-to-landmark-to-click timing only. It does not run gesture prediction and it does not replace the constants automatically.

Hardware recording is deferred by Prince's decision in issue #17. The steps below remain the future procedure; do not fill measured values during the current build-only work.

## Record each run

1. Run `npm run dev`, then open `/src/vision/spike/` in desktop Chrome.
2. Put the camera at 640x480 and frame the real table edge so it aligns with the red `y = 0.60` line. Keep both the tap point and hand visible.
3. Put a phone on the table with its microphone approximately equally distant from the tap point and laptop speaker. Start one phone audio recording that contains both the acoustic tap and Airchestra's click.
4. Click **Start camera and audio**, allow the camera, and wait for the page to say it is ready.
5. Make at least 30 isolated downward taps through the line. Leave enough space between taps for the click tail and keep the setup unchanged.
6. Download the CSV. Save the phone recording and CSV as `spike-chrome.wav` and `spike-chrome.csv` after converting the recording to mono 48 kHz, 16-bit PCM WAV.
7. Repeat the same setup in Brave with Shields at their default setting, then with Shields down for this site. Save the files using the names in `docs/FIXTURES.md` section 4.

Do not edit or fill `PREDICT_HORIZON_MS` or `FRAME_LAG_MS` during recording. Record the browser version, delivered camera rate, timestamp fields present, output device and any invalid tap exclusions separately.

## Analyse the WAV and CSV

1. Keep the page running from `npm run dev` and open `/src/vision/spike/`.
2. Under **Analyse external recording**, select the phone WAV and its matching app CSV.
3. Click **Analyse WAV + CSV**.
4. Save the displayed JSON with the raw recording and CSV. It reports detected taps/clicks, mutually unique matches, ambiguous and unmatched items, signed click-minus-tap latency, the candidate horizon rounded up to 5 ms and candidate frame lag for each timestamp field.
5. Treat the outputs as candidates for Prince's review. Do not replace contract placeholders unless the run has at least 30 valid taps, the setup and field metadata are recorded, and ambiguous/unmatched counts are acceptable.
