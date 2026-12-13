# תמר (Tamar) — Hebrew AI Study Companion

**תמר (Tamar)** is a responsive, iPhone-ready **Hebrew RTL** study companion web app built with Vite, React, and TypeScript. Study with a drift-free countdown timer, receive warm Hebrew voice encouragement every completed hour (*"כל הכבוד! עברנו שעה, בואו נמשיך!"*), keep your iPhone screen awake while studying, and optionally turn on live local microphone listening so Tamar reacts in real time when you speak aloud.

---

## בעברית — תקציר

**תמר** היא מלוות למידה בעברית המותאמת לאייפון ולמחשב:
- **טיימר לימודים מדויק (`Date.now`)**: בחירה מהירה (30 דק׳, שעה, שעה וחצי, שעתיים, 3 שעות) או זמן מותאם אישית, טבעת התקדמות ומד שעות שהושלמו.
- **עידוד קולי ווידאו אמיתי בחצי שעה ובכל שעה עגולה**: *"חצי שעה מאחורינו! ממשיכים ככה!"* (30 דק׳, 90 דק׳...) ו־*"כל הכבוד! עברנו שעה, בואו נמשיך!"* (60 דק׳, 120 דק׳...) — בווידאו החי של נועה ובאודיו טבעי גם לאווטארים הפוטוריאליסטיים, עם גיבוי אוטומטי ל־`speechSynthesis` ובועת דיבור מונפשת.
- **הסתר / הצג טיימר (`הסתר טיימר` / `הצג טיימר`)**: בלחיצה אחת אפשר להעלים לגמרי את ספרות הטיימר במסך הראשי, במסך המלא ובחלון הצף כדי ללמוד בשקט מלא מול נועה — בזמן שהעידוד ב־30 דק׳ וב־60 דק׳ ממשיך לפעול אוטומטית.
- **מצב הדגמה ובדיקה מיידית**: כפתורי **"בדיקת 30 דק׳"**, **"בדיקת שעה"** ומתג **"מצב הדגמה (20 שניות)"** (לסירוגין 30 דק׳ / שעה כל 20 שניות) להתנסות מיידית.
- **חלון צף מעל הכל (כמו Google Meet — Document Picture-in-Picture)**: כפתור **`חלון צף`** ישירות על הווידאו (ומתג **"חלון צף אוטומטי במעבר טאב"**) משאיר את נועה, הטיימר והכפתורים מעל כל לשונית או כשהדפדפן ממוזער ב־Chrome/Edge, עם גיבוי אוטומטי של Canvas Video PiP (Safari Desktop/Firefox) ו־Native Video PiP באייפון.
- **מצב מסך מלא לווידאו (דסקטופ + אייפון)**: כפתור **`מסך מלא`** ישירות על גבי מסגרת הווידאו מרחיב את נועה למסך מלא מקצה לקצה (`100vw × 100dvh`) עם פס בקרה צף ומינימלי (`Escape` או `יציאה` לחזרה חלקה ללא עצירת הווידאו).
- **שמירת מסך דלוק לאייפון ולמחשב**: Screen Wake Lock API עם חידוש אוטומטי בחזרה לטאב, בתוספת גיבוי וידאו שקט מוטמע (`playsInline muted loop`) לתאימות מקסימלית ב־iOS Safari.
- **בחירת מלוות למידה (וידאו חי + אווטארים פוטוריאליסטיים)**: ברירת מחדל של **נועה (חי)** בווידאו אמיתי רציף עם דיבור טבעי מובנה בסיום כל שעה, לצד שני אווטארים פוטוריאליסטיים (**תמר** / **נועה**) — עם מעבר מיידי שנשמר אוטומטית וטבעות קול בזמן אמת (מיקרופון מקומי בדפדפן בלבד).
- **מוכנה לסוכן AI קולי עתידי**: ארכיטקטורת `CompanionAgentAdapter` מוכנה לחיבור עתידי ל־Gemini Live, OpenAI Realtime או Pipecat.

---

## Key Features

1. **Drift-Free Countdown Study Timer**: Wall-clock timestamp math (`Date.now()`) immune to iOS Safari / background tab timer throttling, with quick presets (`30m` – `3h`), custom hours/minutes stepper, elapsed time readout, and completed hours badge.
2. **Half-Hour & Hourly Hebrew Voice/Video Encouragement**:
   - Fires automatically at every 30-minute mark (`30m, 90m, 150m...` — *"חצי שעה מאחורינו! ממשיכים ככה!"*) and every 60-minute mark (`60m, 120m...` — *"כל הכבוד! עברנו שעה, בואו נמשיך!"*), alternating every 20s in Demo Mode (`20s -> 30m`, `40s -> 1h`).
   - Pre-primes both `video-half-hour.mp4` and `video-celebrating.mp4` synchronously inside user gestures for iPhone Safari, and preloads `half-hour-complete.mp3` + `hour-complete.mp3` for photo presets with female `he-IL` `speechSynthesis` + Web Audio chime fallback.
3. **Hide / Show Timer Everywhere (`הסתר טיימר` / `הצג טיימר`)**:
   - Persisted toggle synced across the main page (centers the companion with quick Start/Pause/Test controls), fullscreen HUD, Document PiP floating window (100% pure unobstructed face when unhovered, zero timer text in all 3 sizes), and Canvas Video PiP fallback.
3. **iPhone & Desktop Keep-Awake (`useWakeLock`)**:
   - Uses the native Screen Wake Lock API (`navigator.wakeLock.request('screen')`) with automatic `visibilitychange` re-acquisition.
   - Pairs with an embedded minimal silent inline H.264 `<video playsInline muted loop>` fallback triggered inside the Start user gesture for iOS Safari / standalone PWA reliability.
4. **Live Video Companion & Photorealistic Avatar Selector (`CompanionAvatar`)**:
   - Dynamically loads `./assets/manifest.json` (`avatars[]`) with **נועה (חי)** (`id: "live-video"`) as the default dual-video crossfade companion (`video-idle.mp4` looping seamlessly while studying, crossfading to `video-celebrating.mp4` with built-in Hebrew audio on hourly milestones with zero double audio and iOS Safari gesture pre-unlock), plus photorealistic portrait options (**תמר** and **נועה**, persisted in `localStorage`) and an illustrated SVG fallback.
5. **Local Opt-In Microphone Mode & Future Agent Bridge**:
   - Real-time local Web Audio `AnalyserNode` + VAD (`useVoiceListener`) — audio never leaves the browser.
   - Typed `CompanionAgentAdapter` (`src/services/agentBridge.ts`) ready for future real-time conversational AI tutors.
6. **Video-First Fullscreen Mode (`useFullscreenMode`)**:
   - One-tap **`מסך מלא`** button directly on the video/companion corner expands the live video edge-to-edge (`100vw × 100dvh`, `object-cover`) with an ultra-minimal floating exit pill and slim translucent bottom timer bar (`HH:MM:SS`, Start/Pause, Test Praise, Mic, Mute): uses the native Fullscreen API on Desktop/Android (`fullscreenchange` + `Escape`) and full-viewport immersive mode on iPhone Safari with zero `<video>` unmount or playback reset.
7. **Google Meet-Style Always-On-Top Floating Window (`usePictureInPicture`, `FloatingCompanionPip`)**:
   - **Tier 1 (Document PiP — Desktop Chrome/Edge 116+)**: Opens an interactive always-on-top floating window (`createPortal`) with live `video-idle.mp4` -> `video-celebrating.mp4` crossfade, live countdown `HH:MM:SS`, progress bar, and working Start/Pause, Test Praise, Mic, Mute, and Return-to-Tab buttons — plus a calm placeholder in the main tab ensuring zero double audio.
   - **Auto-PiP on Tab Switch**: Registers `navigator.mediaSession.setActionHandler('enterpictureinpicture', ...)` (controlled by the persisted **"חלון צף אוטומטי במעבר טאב"** toggle) plus `play`/`pause` MediaSession timer actions.
   - **Tier 2 & Tier 3 Fallbacks**: Offscreen `640×400` `setInterval`-driven Canvas+HUD `captureStream` Video PiP for Safari Desktop/Firefox (keeps updating while minimized!), and native `webkitSetPresentationMode('picture-in-picture')` on the real video for iPhone Safari.

---

## iPhone Tips

- Tap **התחל** (Start) directly so iOS Safari unlocks Web Audio and activates the keep-awake engine inside a user gesture.
- Make sure your iPhone's physical Ring/Silent switch isn't silencing browser media if using Web Speech fallback, and keep volume up for the hourly voice cheer.
- For a full-screen app experience, tap **Share → Add to Home Screen** (`הוסף למסך הבית`) in Safari.

---

## Avatar & Hebrew Voice Architecture Guide

For a deep dive into avatar generation options, Israeli Hebrew TTS providers, audio-reactive lip-sync, and upgrading Tamar into a full real-time AI voice tutor, see:

- [`docs/AVATAR_AND_VOICE_GUIDE.md`](./docs/AVATAR_AND_VOICE_GUIDE.md)

---

## Local Development

```bash
npm install
npm run dev
```

Build for production (GitHub Pages compatible with `base: './'`):

```bash
npm run build
npm run preview
```
