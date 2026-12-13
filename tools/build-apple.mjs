// Builds data/apple.json (Apple Music 30 s preview URLs + where the head starts) from the research file.
// Usage: node tools/build-apple.mjs /workspace/jazz-trainer-research/apple-previews.json
// Only URLs and offsets are stored - no audio is downloaded or hosted; the app streams previewUrl straight from Apple.
import fs from 'node:fs';
const src = process.argv[2] || '/workspace/jazz-trainer-research/apple-previews.json';
const research = JSON.parse(fs.readFileSync(src, 'utf8'));
const clips = JSON.parse(fs.readFileSync(new URL('../data/clips.json', import.meta.url), 'utf8'));
const clipArtist = new Map(clips.map((c) => [c.title, c.artist]));

// Compilations / "cover band" / smooth-jazz / lounge / karaoke / holiday releases: a different feel from the classic recordings - never used.
const SMOOTH = /smooth jazz|lounge|cocktail|karaoke|tribute|instrumental versions|piano bar|chill|relax|spa\b|dinner|restaurant|background|elevator|easy listening|christmas|xmas|\bholidays\b|kenny g\b|dave koz|o'neill brothers|\bcover(s|ed)?\b/i;
const MIN_REMAINING = 8; // seconds of preview left after the head starts
const PLAY_LEN = 18;

const out = {}; const rows = [];
for (const [title, t] of Object.entries(research.tunes)) {
  const cands = [];
  for (const c of t.candidates) {
    if (!c.previewUrl || !c.instrumental) continue;
    if (SMOOTH.test([c.artistName, c.collectionName, c.trackName].join(' | '))) continue;
    const dur = c.previewDuration || 30;
    for (const [cov, tier, off] of [['full', c.fullTier, c.fullHeadOffset], ['opening', c.shortTier, c.shortHeadOffset]]) {
      if (!(tier >= 2) || off == null || dur - off < MIN_REMAINING) continue;
      const year = parseInt(c.year, 10) || 0;
      const score = (cov === 'full' ? 0 : 20) + (tier === 3 ? 0 : 8) + (c.sameArtist ? -6 : 0) + (year && year <= 1975 ? 0 : year <= 1999 ? 3 : 6) + (dur - off < 14 ? 6 : 0);
      cands.push({ score, cov, tier, off, dur, c });
    }
  }
  cands.sort((a, b) => a.score - b.score || b.tier - a.tier);
  const best = cands[0];
  if (!best) { rows.push([title, 'youtube']); continue; }
  const { c } = best;
  out[title] = {
    id: c.trackId, url: c.previewUrl, start: +best.off.toFixed(2), end: +Math.min(best.off + PLAY_LEN, best.dur - 0.2).toFixed(2),
    artist: c.artistName, track: c.trackName, album: c.collectionName, year: c.year,
    coverage: best.cov === 'full' ? 'full head' : 'opening phrase', tier: best.tier === 3 ? 'verified' : 'probable',
  };
  rows.push([title, best.cov, best.tier, c.artistName]);
}
fs.writeFileSync(new URL('../data/apple.json', import.meta.url), JSON.stringify({ generated: research.generated, note: 'Apple Music 30 s preview URLs (streamed from Apple, never hosted). start/end = seconds into the preview.', tunes: out }, null, 1));
const n = Object.keys(out).length;
console.log(`apple: ${n} tunes, youtube-only: ${clips.length - n}`);
if (process.env.VERBOSE) for (const r of rows) console.log(r.join(' | '));
