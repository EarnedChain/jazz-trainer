# Jazz Trainer

A personal, phone-first practice app for jazz piano, like Tenuto plus a few things Tenuto doesn't have:

* **Chords**: a keyboard lights up a chord and you name it, inversion included. Tap root, quality and inversion, or type the name (`Cmaj7/E`, `C∆7/E`, `Dm7 1st inversion`, `F#ø7`, `G7/B`, `Bb-7`, enharmonics OK).
  Covers triads (maj, min, °, +, sus4), 7th and 6th chords (Δ7, 7, min7, ø7, °7, -Δ7, 7♯5, Δ7♯5, 7♭5, 7sus, 6, min6), extensions (9, maj9, m9, m11, 13, 7♭9, 7♯9, 7alt, 6/9), Bill Evans A/B rootless voicings, and every inversion. Grading compares the actual notes and the bass note, so Am7/C counts for C6 and dim7 enharmonics count.
* **Scales & degrees**
  * *Name it*: see a scale on the keyboard (tonic marked) and say which one it is.
  * *Build it*: tap the notes of a named scale.
  * *Degrees*: "What is the ii chord in E♭ major?" (Fmin7), "Gmin7 is the ii of which major key?" (F), "What is the 13th degree of D♭ major?" (B♭), "In A♭ major, F is which degree?" (13); scale degrees use upper-extension names (1, ♭9, 9, ♭3, 3, 11, tritone, 5, ♭13, 13, ♭7, 7). Works in major, natural, harmonic and melodic minor, with triads or 7th chords.
  * Scales covered: major, the 7 modes, harmonic and melodic minor, lydian dominant, altered, pentatonics, blues, whole tone, both diminished scales.
* **Standards by ear (Learning pool, default)**: start with ~15 famous tunes. Each new tune is played once with its title shown ("New tune: …"), then quizzed by typing the title (autocomplete and matching are limited to the pool). A tune is *learned* after 3 correct typed answers spread out (≥3 other cards in between, or a new session 15+ min later). A miss shows and replays the title, lowers mastery by 1 and brings the tune back in ~3 cards. When fewer than 8 pool tunes are unlearned, 1–3 new tunes are added automatically (most popular first, verified clip start times preferred). Pool state is in `localStorage` (`pool` key); logic is in `js/pool.js`.
* **Standards, Full 1,460 mode**: the original quiz — hear a clip, pick from multiple choice or type the title (autocomplete over the 1,460 titles in the iReal Pro *Jazz 1460* playlist).
  * **YouTube clips (default, 193 bundled)** of classic recordings. They play through the official embedded player with the video covered until you answer. Choices are picked to be similar in style, era and key family to the answer. You can fix the start/end of any clip, flag bad ones, and add your own (paste a URL, set start/end).
  * **Head start times**: each clip's start was found by aligning the recording's audio against the tune's lead-sheet melody (chroma + dynamic time warping, cross-checked with a rigid sliding match; the lead sheets are only used offline for analysis and are not bundled). `startConfidence` is `verified` (98: both methods agree with a strong, unambiguous score), `probable` (weaker match) or `unconfirmed` (kept, with a "review" badge). This is automatic, not human-checked.
  * **Optional (off by default, Settings)**: the 22 public-domain synth melodies and "My snippets" (import a MIDI or MusicXML file, or type notes, e.g. `E4:1 F#4:1 G4:1 E4:1 | D4/h.`).
* **Spaced repetition**: every item has its own record. Missed items come back sooner (Leitner boxes plus weighted random picks). There are streaks, a 14-day chart and a "needs work" list. Everything is stored in `localStorage` and can be exported/imported as JSON.
  * **Apple Music previews (default audio source)**: for the ~163 tunes whose 30-second Apple preview catches the head (or its opening phrase) the quiz streams that preview, starting at the melody (offsets in `data/apple.json`, built by `tools/build-apple.mjs`). The other tunes, and any preview that fails to load or play, use the YouTube clip automatically. Settings → Audio source → **YouTube only** switches back to the old behavior. Nothing is hosted or cached: the app only stores Apple's preview URLs and streams them from Apple.
  * Rollback: tag `youtube-only-backup` / branch `backup/youtube-only` hold the last YouTube-only version (jt-v5).
* **PWA**: add it to your iPhone home screen and it works offline (YouTube clips still need internet).

## Run locally

```bash
cd jazz-trainer
python3 -m http.server 8765
# open http://localhost:8765/  (use a real server; ES modules don't load from file://)
```

## Tests

```bash
node tests/run-tests.mjs            # unit tests: chord spelling, inversions, answer parser, scales, diatonic chords, MIDI/text import, SRS
# headless browser smoke test (needs Chrome + `npm i puppeteer-core` somewhere on the module path):
node tests/browser-smoke.mjs http://localhost:8765/
```

## Deploy to GitHub Pages

Everything uses relative paths and there is no build step, so the folder can be served as-is.

1. Create an empty repo on GitHub, e.g. `jazz-trainer` (it can be private if your plan supports private Pages).
2. Push this folder:
   ```bash
   cd jazz-trainer
   git init && git add . && git commit -m "Jazz Trainer"
   git branch -M main
   git remote add origin https://github.com/<you>/jazz-trainer.git
   git push -u origin main
   ```
3. On GitHub, go to **Settings → Pages → Build and deployment**, set **Source: Deploy from a branch**, pick **Branch: `main` / `(root)`**, and save.
4. After a minute the app is live at `https://<you>.github.io/jazz-trainer/`. The `.nojekyll` file stops Jekyll from processing it.
5. On iPhone, open that URL in Safari, then **Share → Add to Home Screen**.

When you ship an update, bump `VERSION` in `sw.js` so installed copies pick up the new files. You can also use **Progress → ⚙ → Check for app update**.

## iPhone notes

* Audio starts on your first tap; iOS doesn't allow sound before that. The app also plays a silent `<audio>` element and sets `navigator.audioSession.type = 'playback'`, so Web Audio is usually heard even with the ring/silent switch on. iOS doesn't always honour that, so if a quiz is silent, check the switch and the volume.
* Apple previews and YouTube clips both start from your tap on **Play** and use `playsinline`. If a clip won't start, tap the covered video box once.

## Files

```
index.html            app shell (tab bar, settings sheet)
manifest.webmanifest  PWA manifest      sw.js  service worker (offline shell; YouTube is never cached)
css/app.css           mobile-first styles, dark by default, follows the system light/dark setting
js/app.js             tab router, audio unlock, SW registration
js/music.js           theory core: spelling, chords, inversions, scales, diatonic chords, answer parsers
js/keyboard.js        SVG keyboard     js/audio.js  Web Audio piano synth and iOS unlock
js/srs.js             spaced repetition, stats, storage, export/import
js/importers.js       text-note format, MIDI parser, MusicXML/.mxl parser
js/yt.js              YouTube IFrame API wrapper (start/end window, gesture-safe play)
js/apple.js           Apple preview player (HTML5 audio, seek-to-head, automatic YouTube fallback)
js/view-*.js          the four screens
data/jazz1460.json    1,460 titles (title, composer, style, key) from the iReal Pro "Jazz 1460" playlist
data/standards-pd.json  public-domain melody snippets (notes + chords)
data/apple.json       Apple preview URLs + head offsets (streamed, never hosted)
data/clips.json       YouTube clips (title, videoId, start, end, artist, recording, verified, startConfidence, needsReview)
tests/                unit tests and browser smoke test
```

## Data and copyright

* **Titles**: from the iReal Pro forum thread "Jazz 1460 Standards – Individual Songs" (forums.irealpro.com/threads/jazz-1460-standards-individual-songs.27435). Only the title, composer, style and key were taken from each chart link. No chord charts are included.
* **Melodies**: only US public-domain songs (published in 1930 or earlier). Notes and chords come from the first 8 bars of the refrain in the [OpenEWLD](https://github.com/00sapo/OpenEWLD) public-domain lead-sheet dataset (a subset of Wikifonia). OpenEWLD's own "public domain" rule is based on authors' death dates, so the app also filters by publication year, 1930 or earlier.
* **Vocals**: every clip has a `vocals` flag (checked on the clipped section with a Demucs vocal stem plus a PANNs singing/speech tagger). Clips with `vocals: true` stay in the quiz and just show a small 🎤 badge. A swapped recording carries `replaces: <old video id>` so per-clip stats move over.
* **Copyrighted standards**: these are never transcribed. They only play as YouTube clips through YouTube's official embedded player.

## Audio

Note and chord playback uses samples from the Salamander Grand Piano V3 by Alexander Holm, licensed CC-BY 3.0 (https://creativecommons.org/licenses/by/3.0/), from https://archive.org/details/SalamanderGrandPianoV3. Samples were trimmed, resampled to 32 kHz and encoded as MP3.
