# Our Little Universe — Next Enhancement Plan

Add spoken keepsakes, live partner heart reactions, a printable monograph memory book, and tactile parallax/starlight depth across the romantic universe while keeping every existing chapter, vault, and shared cloud-room feature intact.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> The four choices below are confirmed from our planning session and define the full scope of this update.

- **Confirmed Decision 1 (New Chapter)**: Add a **Voice Notes & Spoken Love Letters** chapter where either partner can record spoken messages directly in the browser (with a live waveform meter) or upload short audio clips, then replay them anytime.
- **Confirmed Decision 2 (Shared Room Interaction)**: Add **Synced Heart Reactions** on every Memory Scrapbook photo (grid and lightbox) and every Our Story timeline entry, synced live across connected devices inside the shared couple room.
- **Confirmed Decision 3 (Keepsake Export)**: Add a **Printable Keepsake Poster & Memory Book Export** modal allowing the couple to switch between a single-page framed anniversary poster and a multi-page monograph storybook formatted cleanly for saving as PDF or printing.
- **Confirmed Decision 4 (Atmosphere & Motion)**: Add **Subtle Parallax Depth** across the hero backdrop and floating polaroids paired with a **Gentle Cursor Star Trail** rendered on the ambient starlight canvas.

> [!NOTE]
> Short voice-note clips can exceed cloud document size limits if unconstrained. By default, full-quality recordings will save locally in browser storage with full backup export/import support, while a concise metadata list syncs across devices—and optional compact voice clips can be kept under a strict size cap if cross-device audio playback is needed later.

---

### 1. Overview & Core Concept

- **What It Does**:
  - Lets partners capture and replay intimate spoken messages ("Open when you can't sleep", anniversary voice notes, quick laughs) alongside written letters.
  - Turns the Scrapbook and Timeline into a living shared space where tapping a heart softly echoes across both devices in real time.
  - Turns years of saved photographs, stories, reasons, and vows into a timeless keepsake poster or multi-page printable memory book ready to frame or bind.
  - Elevates desktop and pointer movement with subtle cinema depth and a whisper-soft trailing constellation of champagne-rose star sparks.
- **Target Audience / Persona**: Couples using *Our Little Universe* as a private, installable memory keepsake on phones and desktops—both when together and long-distance.
- **Key Value**: Preserves human voice alongside photos and text, encourages effortless daily affection via one-tap heart reactions, and turns digital memories into a tangible printed heirloom.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. *Voice Notes & Spoken Love Letters*: Navigate to the new **Voice Notes** chapter (Chapter X, gently shifting Final Scene to page 12). Tap **Record Voice Note** to request microphone access, watch the subtle rose-gold waveform react to your voice, add a title and optional author/note, tap **Stop & Save**, or choose **Upload Audio Clip** as an alternative. Each saved note appears in a sleek dark-crimson card with play/pause, scrub bar, elapsed/total time, delete, and a quiet unboxed metadata line (`Speaker · Date · Duration`).
  2. *Synced Heart Reactions*: Each scrapbook polaroid, lightbox view, and timeline milestone displays a quiet unboxed heart button with a tabular count (`♥ 4`). Tapping sends an immediate gentle heart burst, toggles your device's heart state smoothly within 200ms, and pushes the updated reaction count live to your partner's screen.
  3. *Printable Keepsake Poster & Memory Book*: Accessible from the Owner Dashboard and the Scrapbook header strip via **Print Keepsake**. Opens a clean preview dialog where the user switches between two layouts:
     - **Anniversary Poster (1 page)**: Hero title, couple quote, November 29 start date & live milestone count, centerpiece photo, and a small grid of favorite frames styled like a fine-art exhibition print.
     - **Memory Book (Multi-page)**: Cover page, Our Story timeline monograph, curated photo gallery spreads, full Love Letter, Reasons Why I Choose You, and Bucket List summary—each styled on crisp ivory paper with deep burgundy serif type and clean page breaks for `Save as PDF` / print.
  4. *Subtle Parallax & Cursor Star Trail*: Moving the mouse across desktop viewports shifts the hero backdrop slightly backward and drifts floating polaroids in gentle depth layers (`transform` only). A delicate trail of fading warm rose-gold and champagne star motes follows pointer movement on the ambient background canvas. Both automatically disable on coarse touch screens and when reduced-motion preferences are enabled.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Dark romantic cinema monograph — rich velvet obsidian and deep crimson surfaces with brushed rose-gold accents, echoing the existing 11 chapters and editorial serif typography.
  - *Color Palette & Mood*: Maintains the existing 60-30-10 balance — 60% deep obsidian/burgundy canvas, 30% dark wine card surfaces and hairline dividers, 10% warm crimson and rose-gold focal accents for CTAs, active waveforms, and heart reactions. Print preview flips cleanly to high-contrast warm ivory paper (`#FBF6F1`) with deep burgundy ink (`#3A0918`) so physical prints use ink gracefully and look timeless.
  - *Typography & Hierarchy*: Keeps the existing expressive editorial serif pairing (`Cormorant Garamond` / `Playfair Display` display headings) paired with clean body sans (`Plus Jakarta Sans` / `DM Sans`) and tabular numerals (`tabular-nums`) for voice durations, reaction counts, and poster dates. All static metadata (dates, speakers, durations) renders as clean unboxed inline text separated by `·` rather than pill enclosures. Headlines balance cleanly with zero ghost watermarks.
  - *Component Styling & Layout*: Single-elevation cards with subtle hairline borders and generous spacing—no nested bordered boxes or thick colored left stripes. Full 1440px desktop composition for the voice recorder studio and keepsake preview, collapsing cleanly to single-column cards on mobile.

- **Interactive Feedback & Motion**:
  - Recording pulse and live waveform bars animate smoothly via GPU transforms and canvas rendering.
  - Heart reactions respond instantly (<200ms) with a subtle scale spring and micro heart particle puff.
  - Print dialog shows clear empty-state guidance if no photos are uploaded yet, plus direct browser print/PDF trigger.
  - Graceful fallback when microphone permission is denied or unavailable (explains clearly and highlights the audio file upload button).

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Voice Note Storage Strategy**
  - *Chosen Approach*: Store recorded and uploaded voice blobs locally in IndexedDB (with full backup export/import support), while keeping a lightweight `voiceNotesMeta` list (title, speaker, date, duration) ready for optional cloud sync metadata.
  - *Why*: Audio recordings quickly exceed the 1 MB Firestore document cap and bloat daily quota usage; IndexedDB handles multi-megabyte recordings effortlessly offline and inside the installed PWA.
  - *Alternatives Considered*: Embedding raw base64 audio inside Firestore documents (risks hitting document size limits and failing writes).

- **Decision 2: Live Heart Reaction Data Structure**
  - *Chosen Approach*: Store a compact `reactions` map on the shared universe document mapping each memory ID (`photo:<id>` / `story:<id>`) to its aggregate heart count, plus a per-device liked set stored locally so each partner can toggle their own heart naturally.
  - *Why*: Fits strictly inside Firestore's free-tier quota, updates instantaneously for both devices via the existing room listener, and avoids creating dozens of extra per-item listeners.
  - *Alternatives Considered*: Creating a separate subcollection document per reaction (much higher read/write overhead for a two-person private universe).

- **Decision 3: Print / PDF Keepsake Engine**
  - *Chosen Approach*: Build a dedicated print-ready monograph container paired with `@media print` rules and live format switching (**Poster** vs. **Memory Book**) inside an in-app preview modal.
  - *Why*: Zero heavy external PDF dependencies, razor-sharp vector typography, instant rendering of local photos and fonts, and native browser "Save as PDF" + paper printing across desktop and mobile.
  - *Alternatives Considered*: Client-side canvas-to-PDF rasterization (heavier bundle size and blurry text on high-DPI prints).

- **Decision 4: Parallax & Star Trail Performance**
  - *Chosen Approach*: Reuse the existing full-viewport ambient universe canvas for cursor star sparks (capped particle pool, additive warm alpha fading) and drive parallax exclusively through `transform: translate3d(...)` inside `requestAnimationFrame` with smooth lerp damping.
  - *Why*: Keeps compositor-only 60fps performance with zero extra canvas elements and respects `prefers-reduced-motion` and touch devices automatically.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:
```text
┌──────────────────────────────────────────────────────────────────────┐
│                       Local & Cloud Persistence                      │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐  │
│  │ IndexedDB (Device Media)    │   │ Shared Firestore Room        │  │
│  │ · Photos & Full Audio Blobs │   │ · Settings, Story, Capsules  │  │
│  │ · Voice Note Recordings     │   │ · Daily Prompts & BucketList │  │
│  │ · Music Playlist & Videos   │   │ · reactions { key: count }   │  │
│  └──────────────┬──────────────┘   └──────────────┬───────────────┘  │
└─────────────────┼─────────────────────────────────┼──────────────────┘
                  │                                 │
                  ▼                                 ▼
┌──────────────────────────────────────────────────────────────────────┐
│                      Application State & Engine                      │
│  · Local liked-heart set + synced reaction counts                    │
│  · MediaRecorder voice capture + Web Audio analyser waveform         │
│  · Smooth lerp parallax controller (Hero + floating polaroids)       │
│  · Shared ambient universe canvas (petals + stars + cursor trail)    │
└───────┬─────────────────┬────────────────────┬───────────────────────┘
        │                 │                    │
        ▼                 ▼                    ▼
┌──────────────┐  ┌──────────────────┐  ┌──────────────────────────────┐
│ Voice Notes  │  │ Scrapbook &      │  │ Printable Keepsake Modal     │
│ Chapter (X)  │  │ Story Timeline   │  │ · 1-Page Anniversary Poster  │
│ · Record UI  │  │ · Heart Reaction │  │ · Multi-Page Memory Book     │
│ · Waveform   │  │   Button + Count │  │ · Native Print / Save PDF    │
│ · Audio List │  │ · Live Sync      │  │                              │
└──────────────┘  └──────────────────┘  └──────────────────────────────┘
```

- **Data Model & State**:
  - **Voice Notes (local binary + metadata)**: Each record holds an ID, title, speaker name, recorded date, duration in seconds, MIME type, and audio blob saved in IndexedDB; included in full backup export/import.
  - **Reactions (synced map)**: Bounded object on the shared universe document (capped at 300 keys, numeric non-negative counts) paired with a local liked-ID array so partners can toggle hearts cleanly without duplicate inflation on a single device.
  - **Blueprint & Security Rules Update**: Add `reactions` (bounded map `<= 300`) to the shared universe schema and security rules allowlist, keeping strict validation and redeploying rules once updated.
  - **Microphone Permission**: Request `microphone` frame permission metadata so live voice recording works cleanly when supported by the browser/host environment.

- **Interactive Component & State Mapping**:
  - *Voice Recorder Studio*: Handles permission checks, start/pause/stop capture via `MediaRecorder`, live frequency bar canvas via `AudioContext`, instant preview before saving, validation for empty audio, and upload fallback for existing voice files (`.mp3`, `.m4a`, `.wav`, `.webm`).
  - *Voice Notes List*: Play/pause single active track at a time (automatically pausing background Music Room playback so sounds never clash), scrub slider, formatted `mm:ss` durations, and delete confirmation.
  - *Heart Reaction Controls*: Mounted on polaroid frames, lightbox detail footer, and timeline scenes; optimistic local state update, micro heart burst animation, debounced cloud room sync, and immediate re-render upon remote snapshot updates.
  - *Keepsake Print Preview*: Dynamically compiles the latest photos, title, November 29 timer summary, timeline entries, love letter, reasons, and bucket list into either the Poster view or multi-page Memory Book view; supports live layout toggle and triggers `window.print()` with dedicated `@media print` isolation styles.
  - *Parallax & Star Trail*: Listens passively to pointer movement on fine-pointer desktops, updates normalized target coordinates, interpolates hero layer offsets smoothly, and spawns soft capped champagne-rose star sparks inside the existing ambient canvas loop.
