# ANIMORA STUDIO — Free Mobile Deployment & Android Chrome Guide

## 1. Install on Android Chrome (Zero Cost, No PC Required)

Service Workers and PWA installation require **HTTPS** (or `http://localhost`).

### Option A: Free Static Hosting (Recommended)
Upload the `animora-studio` folder to any 100% free HTTPS static host directly from Android Chrome:
1. **GitHub Pages** (Free): Create a repo on GitHub mobile/web, upload the files, enable **Settings → Pages → Deploy from branch**.
2. **Netlify Drop** (Free): Zip the folder, open `app.netlify.com/drop` in Android Chrome, and drop the ZIP.
3. **Cloudflare Pages** (Free): Connect a GitHub repo or upload directly.

### Option B: 100% Local on Android via Termux (No Internet Needed)
1. Install **Termux** (from F-Droid).
2. Run:
   ```bash
   pkg install python
   cd /sdcard/Download/animora-studio
   python -m http.server 8080
   ```
3. Open `http://localhost:8080` in Android Chrome.

### Installing as an App
1. Open the hosted URL (or `http://localhost:8080`) in **Android Google Chrome**.
2. Tap the **Install App** button in the top bar (or Chrome menu **⋮ → Add to Home screen / Install app**).
3. Once installed, all 3D engine assets, Three.js modules, and your IndexedDB projects work **100% offline**.

## 2. Known Mobile Limitations (Transparent Engineering Notes)
- **MP4 vs WebM**: Android Chrome's `MediaRecorder` natively encodes `video/webm` (VP8/VP9). Direct `video/mp4` recording depends on the specific Android/Chrome build and is checked at runtime in **Export Studio**. WebM files play directly in Android Chrome and VLC, or can be remuxed to MP4 in Termux (`ffmpeg -i episode.webm -c copy episode.mp4`).
- **20–30 Minute Episodes**: Never render an entire 30-minute episode in one pass. Use **Render / Resume Shots** in **Export Studio**, which renders shot-by-shot into IndexedDB so you can pause, resume, or retry without exhausting smartphone RAM.
- **Local AI**: Deterministic screenplay parsing, scene planning, procedural 3D character rigs, and Web Audio synth BGM/SFX run 100% locally. Heavy diffusion video or text-to-3D mesh generation cannot run on smartphone GPUs; import free `.glb` models from Sketchfab/Poly Pizza or use the built-in customizable 3D rigs.
