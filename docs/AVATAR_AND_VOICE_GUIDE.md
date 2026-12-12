# Tamar (תמר) — Photorealistic Female Avatar & Hebrew Voice Guide

A practical, engineering-first guide to finding, generating, and wiring a **photorealistic female study companion** who listens, reacts naturally, and encourages you in Israeli Hebrew (e.g. *"כל הכבוד! עברנו שעה, בואו נמשיך!"*) — from today's zero-cost static web MVP to a full real-time conversational AI video companion.

---

## 1. Photorealistic Female Avatar Options

Choose a tier based on how much realism, interactivity, and per-minute cost you want. Every tier uses the same **core rule for visual quality**: keep framing, camera angle, eye height, and warm study lighting locked across every state so transitions feel seamless.

| Tier | Approach | Tools / Providers | Realism & Motion | Latency | Runtime Cost | Offline / iPhone PWA | Best For |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 1 (Shipped MVP)** | Consistent photorealistic portrait set + CSS/Canvas micro-motion & audio-reactive rings | Gemini Imagen / Flux / Midjourney (ref-locked portraits) + CSS breathing/tilt + Web Audio `AnalyserNode` | High visual polish; subtle lifelike breathing, head lean, glow rings | **0 ms** | **$0** | Yes | Instant GitHub Pages / iPhone companion |
| **Tier 2 (Weekend Upgrade)** | Seamless photorealistic video loops (`idle`, `listening`, `celebrating`) + pre-rendered lip-synced speech clips | **Kling**, **Veo**, or **Runway** (image-to-video loops) + **Hedra / D-ID / LivePortrait / MuseTalk / Sync.so** (lip-sync on milestone clips) | Natural blinking, breathing, nodding, smiling, exact mouth sync for hourly praise | **0 ms** (preloaded) | **$0 runtime** (~$2–$10 one-time generation) | Yes (MP4/WebM cached) | Lifelike companion with zero per-minute API bill |
| **Tier 3A (Real-Time Face Layer)** | Decoupled WebRTC photorealistic "face layer" driven by your own Hebrew TTS audio stream | **Simli**, **HeyGen LiveAvatar (LITE mode)** | Real-time lip-sync & micro-expressions over WebRTC from any audio stream | **~150–350 ms** | Per-minute WebRTC streaming | Online only | Best Israeli Hebrew voice (ElevenLabs) + real-time face |
| **Tier 3B (Full Conversational Video AI)** | End-to-end multimodal perception + active listening + expressive video avatar | **Tavus CVI** (Phoenix facial model + Raven perception), **HeyGen LiveAvatar (Full mode)** | Genuine active listening (nods, eye contact, interruption handling, emotional tone) | **~300–600 ms** | Highest (per-minute CVI) | Online only | Deep interactive tutoring / coaching sessions |
| **Tier 3C (Self-Hosted GPU)** | Open-source audio-driven talking-head renderer on your own GPU | **MuseTalk**, **LivePortrait**, **Ditto / SadTalker** | Good-to-great lip-sync & pose transfer; full control over persona & privacy | **~100–300 ms** (on A10G/L4/4090) | GPU hosting | Online / local GPU | Custom R&D, no vendor lock-in |

> **Note on Non-Photorealistic Alternatives:** If you ever want ultra-tiny payloads (<100 KB) with deterministic eye-tracking/visemes, **Rive** (state-machine vector), **Live2D Cubism**, or **Ready Player Me + TalkingHead.js (Three.js)** work well — but for a grounded, warm human study buddy, **Tier 1 -> Tier 2 -> Tier 3A** is the strongest path.

### How to Create a Consistent Photorealistic Persona (Tier 1 & Tier 2)
1. **Generate one "Hero Anchor" portrait first** (`avatar-idle.jpg`):
   - *Subject:* Friendly young Israeli/Mediterranean woman in her mid-20s, warm authentic smile, natural skin texture, cozy knit sweater, sleek over-ear headphones (or resting around neck), centered head-and-shoulders framing at eye level.
   - *Lighting & Background:* Warm desk-lamp key light + soft indigo/midnight ambient bokeh study room behind her (matches Tamar's dark cozy UI so the circular/rounded frame blends cleanly).
2. **Generate `listening` and `celebrating` using image-to-image / character reference** locked to `avatar-idle.jpg`:
   - `avatar-listening.jpg`: Same woman, exact same sweater, headphones, camera distance, and background — leaning slightly forward with an attentive, curious smile.
   - `avatar-celebrating.jpg`: Same woman, exact same framing/background — beaming proud smile, warm celebratory energy (subtle cheer/clap hands near frame edge without shifting eye height).
3. **Upgrade portraits to Tier 2 looping video clips** (zero jarring jumps):
   - Feed `avatar-idle.jpg` as **both the first and last keyframe** into Kling / Runway / Veo (`4–6s`, subtle blinking, breathing, tiny natural head sway). Locking start == end frame guarantees a 100% seamless loop!
   - For the hourly milestone clip (`"כל הכבוד! עברנו שעה, בואו נמשיך!"`), pass `avatar-celebrating.jpg` (or `avatar-idle.jpg`) + `public/assets/hour-complete.mp3` into **Hedra**, **D-ID**, **LivePortrait**, **MuseTalk**, **Sync.so**, or **HeyGen** to produce a 5-second lip-synced `hour-complete.mp4` (`<1.5 MB` H.264 for iPhone Safari). *(Note: Hedra shines for pre-rendered expressive portrait clips; for real-time WebRTC streaming, prefer Simli, HeyGen LiveAvatar, or Tavus.)*

---

## 2. Female Hebrew Voice Generation Options

Target milestone phrase:
> **"כל הכבוד! עברנו שעה, בואו נמשיך!"**

| Provider / Engine | Female Hebrew Voice(s) | Israeli Hebrew Naturalness | Streaming Latency | Pricing Model | Best Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Azure AI Speech / Edge Neural TTS** | `he-IL-HilaNeural` *(female)*, `he-IL-AvriNeural` *(male)* | **Very Good** — crisp, native Israeli pronunciation and natural cadence | ~150–250 ms | Free via Edge TTS for static clips; Azure free tier (500K chars/mo) | Pre-generated static milestone MP3s & budget-friendly server TTS |
| **ElevenLabs (Multilingual v2 / Flash v2.5 / Conversational AI)** *(custom Maya recording shipped in Tamar MVP)* | Multilingual female voices + custom Israeli female Voice Cloning / Voice Library | **Best-in-Class** — warm, expressive, human prosody & natural Hebrew/English code-switching | **~75–100 ms** (Flash v2.5) | Character / credit tiers | Top-quality studio milestones & live voice agent output (standalone TTS or full ElevenLabs Conversational AI) |
| **Gemini Live API (Google)** | Native audio preset voices (automatic Hebrew detection) | **High** — fluid conversational rhythm, interruption handling, mid-sentence English tech terms | **~350–450 ms** end-to-end | Token/audio-minute billing | Unified real-time audio-to-audio Hebrew tutor with minimal plumbing |
| **OpenAI Realtime API (`gpt-realtime`)** | Built-in voices (e.g., `marin`, `shimmer`, `alloy`) | **Good** — strong reasoning & tool calling; add Israeli Hebrew style instructions in system prompt to reduce slight foreign cadence | **~300–500 ms** end-to-end | Audio token billing | Live companion needing heavy tool calling (quiz generation, study logs) |
| **Google Cloud TTS** | `he-IL-Wavenet-A` / `C`, `he-IL-Standard-A` / `C` | **Good** — reliable pronunciation, slightly more formal than ElevenLabs/Hila | ~150–250 ms | Free tier + per-million chars | Simple GCP-native server TTS |
| **Web Speech API (`speechSynthesis`)** *(built-in fallback)* | System `he-IL` voices (e.g., Carmit on iOS/macOS) | **Basic** — robotic compared to neural TTS, varies by OS | Instant (local) | **$0** | Zero-dependency fallback when offline or audio fails |

### Practical Tips for Natural Hebrew TTS
- **Pre-render milestone packs for $0 runtime latency:** Generate a small set of female Hebrew MP3s once with `he-IL-HilaNeural` or ElevenLabs and bundle them in `public/assets/`:
  - Hour 1: `"כל הכבוד! עברנו שעה, בואו נמשיך!"`
  - Hour 2: `"וואו, כבר שעתיים של ריכוז! קח נשימה קצרה ובוא נמשיך!"`
  - Hour 3+: `"מדהים! שלוש שעות של למידה — אני גאה בך!"`
- **Quick local generation command (Azure/Edge neural female voice):**
  ```bash
  uv run --with edge-tts edge-tts --voice he-IL-HilaNeural \
    --text "כל הכבוד! עברנו שעה, בואו נמשיך!" \
    --write-media public/assets/hour-complete.mp3
  ```
- **Pronunciation polish:** Use natural punctuation (`!`, `,`, `—`) for authentic pauses. If a TTS engine misreads an ambiguous unpointed word (e.g., `שעה`, `ספר`, `דבר`), add light **nikud** only on that single word, or spell out numbers/acronyms in Hebrew words (e.g., `"שישים דקות"` instead of `"60 דק׳"`).

---

## 3. How to Mesh Everything Together (Architecture)

### A. Companion State Machine (No Flicker, No Jarring Jumps)

```
                 [Start Timer]
   ┌────────┐ ─────────────────► ┌──────────┐
   │  idle  │ ◄───────────────── │ studying │ ◄──────────────────┐
   └────────┘   [Pause / Reset]  └────┬─────┘                    │
                                      │                          │
                      [Mic VAD > thresh, 180ms]         [Clip / TTS ends]
                                      ▼                          │
                               ┌───────────┐                     │
                               │ listening │                     │
                               └─────┬─────┘                     │
                                     │                           │
                        [Silence > 700ms (future AI)]            │
                                     ▼                           │
                               ┌──────────┐    [Hourly 60m]      │
                               │ thinking │   (high priority)    │
                               └─────┬────┘          │           │
                                     ▼               ▼           │
                              ┌───────────────────────────┐      │
                              │  speaking / celebrating   │──────┘
                              └───────────────────────────┘
```

**Design rules that make it feel alive instead of janky:**
1. **Priority order:** `celebrating` > `speaking` > `thinking` > `listening` > `studying` > `idle`. An hourly milestone always interrupts `listening` cleanly.
2. **Hysteresis / Debounce:** Require ~150–200 ms of speech above threshold to enter `listening`, and ~600–800 ms of silence before leaving `listening`. Without hysteresis, keyboard clicks or breathing cause rapid visual flickering.
3. **Locked eye-anchor crossfade:** Stack portrait images (or `<video>` loops) on top of each other with identical aspect ratio (`1:1`, `object-cover object-top`) and crossfade `opacity` over `250–350 ms`. Never unmount/remount the `<img>` on state change.

### B. Audio-Reactive Motion & Lip-Sync
- **Mic input (Listening reactivity):** Pipe `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })` into a Web Audio `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.8`). Compute smoothed RMS amplitude (`0..1`) to drive:
  - Soft concentric glowing halo rings around the circular avatar.
  - Gentle scale/tilt cue (`1.00 -> 1.03`) while the user is talking.
- **Speaker output (Speaking reactivity):** Route the milestone MP3 through an `AnalyserNode` (or fallback amplitude envelope when using `speechSynthesis`) to pulse the warm amber ring in sync with Tamar's voice — and **always mute/pause mic VAD while Tamar is speaking** so her own voice doesn't trigger `listening`.
- **Upgrading to true lip-sync:**
  - *Pre-rendered clips (Tier 2):* Swap the portrait layer for a preloaded, muted-until-triggered `<video playsInline>` rendered by LivePortrait/MuseTalk/HeyGen — frame-perfect lip-sync on every device.
  - *Live speech (Tier 3):* Stream PCM audio from ElevenLabs/Gemini Live into **Simli** or **HeyGen LiveAvatar (LITE)** and render the incoming WebRTC `MediaStream` inside the exact same circular `<video playsInline autoPlay>` avatar frame.

### C. iOS Safari Gotchas (Must-Haves for an iPhone Study Companion)
1. **Audio Autoplay Lock (60-Minute Trap):** iOS Safari blocks audio played asynchronously (e.g., from a timer callback 60 minutes later) unless audio was unlocked *synchronously* inside a direct user tap.
   - *Fix:* Inside the `התחל` (Start) button click handler, synchronously call `audioCtx.resume()`, prime the reusable `<audio>` element (`play()` muted then `pause()` + `currentTime = 0`), and invoke a silent/zero-volume `speechSynthesis` warmup.
2. **Screen Keep-Awake on iPhone:**
   - Primary: `navigator.wakeLock.request('screen')`, re-acquired on `document.visibilitychange` when returning to foreground.
   - Fallback: A tiny valid base64 muted looping `<video playsInline muted loop>` started synchronously in the Start button tap handler (prevents iOS auto-lock even on older iOS versions or PWA edge cases). Stop it on Pause/Reset to save battery.
3. **Timer Drift Under Safari Background Throttling:**
   - Never decrement `remaining -= 1` inside `setInterval`. Always store `targetEndMs = Date.now() + remainingMs` and `studyStartMs`, computing remaining & elapsed time from wall-clock `Date.now()`.
4. **iOS Mic Audio Routing (`getUserMedia`):**
   - Opening the microphone switches iOS audio sessions into voice-processing mode (which can slightly lower media playback volume). Keep microphone listening **opt-in** (`"מצב האזנה"`) and release `MediaStreamTrack.stop()` immediately when toggled off.

### D. Upgrade Path to a Live Interactive Hebrew Learning Agent

Tamar's frontend already isolates future AI integration behind `CompanionAgentAdapter` (`src/services/agentBridge.ts`), with clean hooks (`connect`, `onAudioLevel`, `onMilestone`, `onFeedback`, `disconnect`). You can swap in a live voice/video AI agent without rewriting the timer or UI:

#### Path 1 — Fastest Live Voice Tutor (Unified Audio-to-Audio)
```
Browser (Mic + WebRTC/WS) ──► Tiny Auth Proxy (ephemeral token)
                                     │
                                     ▼
                       Gemini Live API (or OpenAI Realtime)
                         • System prompt: warm female Israeli study buddy ("תמר")
                         • Receives timer milestones via client events
                                     │
                                     ▼
               Native Hebrew Audio Stream ──► Avatar Audio-Reactive Ring
                                              (or piped into Simli WebRTC face)
```
- **Why pick it:** Lowest engineering surface area; handles Hebrew speech, interruptions, and study Q&A out of the box in <500 ms.

#### Path 2 — Production-Grade Photorealistic Video Companion (Decoupled Pipeline)
```
Browser WebRTC (Audio in / Video+Audio out)
      │
      ▼
Pipecat / LiveKit Agents Server
  ├─ Silero VAD (accurate end-of-turn detection)
  ├─ Hebrew STT (Deepgram / Google Chirp / Groq Whisper)
  ├─ LLM (Gemini / Claude / GPT with Tamar persona + study session memory)
  ├─ ElevenLabs Flash v2.5 (custom warm female Israeli voice, ~75–100ms)
  └─ Photorealistic Face Layer: Simli or HeyGen LiveAvatar (LITE) / Tavus
```
- **Why pick it:** Best possible Israeli Hebrew voice naturalness (ElevenLabs) combined with true WebRTC photorealistic lip-sync, nodding, and active listening — while keeping full control over prompts, study-session tools, and costs.

---

## 4. Recommended Implementation Roadmap

| Stage | What Ships | User Experience | Effort |
| :--- | :--- | :--- | :--- |
| **1. MVP (Today)** | Photorealistic female portrait set (`idle`, `listening`, `celebrating`) + custom warm female Hebrew MP3 (`hour-complete.mp3`) + Web Speech fallback + local mic VAD + iPhone keep-awake | Instant, cozy, reliable study companion on iPhone & desktop at $0/mo | Done |
| **2. Living Loops** | Seamless 5s Kling/Veo/Runway idle & listening `<video>` loops + LivePortrait lip-synced `hour-complete.mp4` + 3–5 varied Hebrew praise clips | Looks genuinely alive on the desk; zero per-minute API cost | ~2 hours |
| **3. Live Hebrew AI Tutor** | Wire `CompanionAgentAdapter` to Gemini Live API (voice) or Pipecat + ElevenLabs Flash v2.5 + Simli/LiveAvatar (photorealistic video) | Talk through study material aloud in Hebrew, ask questions, get spoken quizzes and live feedback | ~1–2 weekends |
