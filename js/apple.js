// Audio source for the Standards quiz: Apple Music 30 s previews (streamed straight from Apple, never hosted or cached),
// with the YouTube clip as an automatic fallback. TunePlayer has the same surface as ClipPlayer (yt.js).
import { ClipPlayer } from './yt.js';

export const APPLE_HOSTS = /^https:\/\/[\w-]+\.(mzstatic\.com|itunes\.apple\.com)\//;
const FAIL_AFTER_MS = 7000; // play requested but nothing is playing yet -> treat as failed
const failed = new Set(); // preview urls that failed this session (retried next launch)

// One <audio> element for the whole app. iOS "unlocks" an element once it is played from a tap and keeps it unlocked when the src
// changes, so we never create a second one. playsinline keeps iPhone from going full screen. It isn't in the page layout.
let audioEl = null;
export function audioElement() {
  if (audioEl) return audioEl;
  audioEl = document.createElement('audio');
  audioEl.id = 'jtApple'; audioEl.preload = 'auto'; audioEl.setAttribute('playsinline', ''); audioEl.setAttribute('webkit-playsinline', '');
  audioEl.controls = false; audioEl.hidden = true; audioEl.style.display = 'none';
  document.body.appendChild(audioEl);
  return audioEl;
}

/** The Apple preview to use for a clip right now, or null (setting off, no preview for the tune, or the url failed). */
export function applyFor(clip, source) {
  const a = clip && clip.apple;
  if (source === 'yt' || !a || !a.url || failed.has(a.url) || !APPLE_HOSTS.test(a.url)) return null;
  return a;
}
export const _failed = failed;

export class TunePlayer {
  /** getSource(): 'apple' | 'yt' (the setting). onError: YouTube error callback. onSource(kind, info): fires when the playing source changes. */
  constructor(hostEl, { onError, onState, getSource, onSource, onFallback } = {}) {
    this.host = hostEl; this.yt = null; this.onError = onError; this.onState = onState;
    this.getSource = getSource || (() => 'apple'); this.onSource = onSource; this.onFallback = onFallback;
    this.clip = null; this.kind = 'yt'; this.apple = null; this.timer = null; this.failTimer = null; this.wantPlay = false; this.seekedOnce = false;
    this._h = null;
  }
  get a() { return audioElement(); }
  activeKind() { return this.kind; }
  activeApple() { return this.kind === 'apple' ? this.apple : null; }

  async cue(clip) {
    this._stopAll();
    this.clip = clip;
    const ap = applyFor(clip, this.getSource());
    if (ap) { this._cueApple(ap); return; }
    this._setKind('yt', null);
    await this._ytCue(clip);
  }
  _setKind(kind, apple, why) { const changed = kind !== this.kind || apple !== this.apple; this.kind = kind; this.apple = apple; if (changed && this.onSource) this.onSource(kind, apple, why); }
  _ensureYt() { if (!this.yt) this.yt = new ClipPlayer(this.host, { onError: this.onError, onState: this.onState }); return this.yt; }
  async _ytCue(clip) { await this._ensureYt().cue(clip); }

  // ---- Apple
  _cueApple(ap) {
    this.yt && this.yt.pause();
    this._detach();
    const a = this.a; this.apple = ap; this._setKind('apple', ap);
    this.seekedOnce = false;
    const on = (ev, fn) => { a.addEventListener(ev, fn); this._h.push([ev, fn]); };
    this._h = [];
    on('loadedmetadata', () => { try { if (a.currentTime < ap.start - 0.25 || a.currentTime > ap.start + 0.25) a.currentTime = ap.start; } catch {} });
    on('seeked', () => { if (a.muted) a.muted = false; });
    on('playing', () => { clearTimeout(this.failTimer); if (a.muted && this.seekedOnce) a.muted = false; });
    on('error', () => this._fail('audio error ' + (a.error ? a.error.code : '?')));
    on('ended', () => { this._stopWatch(); });
    a.muted = false;
    a.src = ap.url; // streamed from Apple (no CORS needed for playback); the service worker never touches cross-origin requests
    try { a.load(); } catch {}
  }
  _detach() { const a = this.a; for (const [ev, fn] of this._h || []) a.removeEventListener(ev, fn); this._h = null; }
  _fail(why) {
    if (this.kind !== 'apple' || !this.apple) return;
    const ap = this.apple; failed.add(ap.url);
    console.warn('Apple preview failed, using YouTube:', why);
    this._stopWatch(); clearTimeout(this.failTimer);
    const a = this.a; this._detach(); try { a.pause(); a.removeAttribute('src'); a.load(); } catch {}
    const wasPlaying = this.wantPlay; this.wantPlay = false;
    this._setKind('yt', null, why);
    const clip = this.clip; if (!clip) return;
    this._ytCue(clip).then(() => { if (wasPlaying && this.clip === clip) this._ensureYt().play(); }).catch(() => {});
    this.onFallback && this.onFallback(why, wasPlaying);
  }
  _applePlay() {
    const a = this.a, ap = this.apple; this.wantPlay = true; this.seekedOnce = false;
    clearTimeout(this.failTimer); this.failTimer = setTimeout(() => { if (this.kind === 'apple' && this.wantPlay && (a.paused || a.readyState < 3)) this._fail('timeout'); }, FAIL_AFTER_MS);
    let p;
    if (a.readyState >= 1) {
      // metadata is in: seek first, then play (both inside the tap handler)
      try { a.muted = false; a.currentTime = ap.start; } catch {}
      this.seekedOnce = true;
      p = a.play();
    } else {
      // can't seek before metadata loads (iOS ignores it): start playing inside the tap (keeps the user gesture) muted, jump to the head
      // as soon as the metadata arrives, and unmute on 'seeked'.
      a.muted = true;
      const seek = () => { try { a.currentTime = ap.start; } catch {} this.seekedOnce = true; };
      if (a.readyState >= 1) seek(); else a.addEventListener('loadedmetadata', seek, { once: true });
      this._mutedGuard = setTimeout(() => { if (this.kind === 'apple' && a.muted && !a.paused) { a.muted = false; } }, 2500);
      p = a.play();
    }
    if (p && p.catch) p.catch((e) => {
      if (e && e.name === 'NotAllowedError') { this.wantPlay = false; clearTimeout(this.failTimer); a.muted = false; this.onFallback && this.onFallback('gesture', false); return; } // needs a tap, not a broken preview
      if (e && e.name === 'AbortError') return; // interrupted by a newer load/pause
      this._fail((e && e.name) || 'play rejected');
    });
    this._watch();
  }
  _watch() {
    this._stopWatch(); const a = this.a, ap = this.apple;
    this.timer = setInterval(() => {
      if (this.kind !== 'apple') return this._stopWatch();
      if (!a.paused && !a.muted && a.currentTime >= ap.end) { a.pause(); this.wantPlay = false; clearTimeout(this.failTimer); this._stopWatch(); }
      if (a.ended) this._stopWatch();
    }, 100);
  }
  _stopWatch() { clearInterval(this.timer); this.timer = null; }
  _stopAll() { this._stopWatch(); clearTimeout(this.failTimer); clearTimeout(this._mutedGuard); this.wantPlay = false; try { if (audioEl) audioEl.pause(); } catch {} this.yt && this.yt.pause(); }

  // ---- shared surface (same as ClipPlayer)
  // call synchronously from a tap handler (iOS needs a user gesture)
  play() {
    if (this.kind === 'apple' && this.apple && !failed.has(this.apple.url)) { this.yt && this.yt.pause(); this._applePlay(); return true; }
    return this._ensureYt().play();
  }
  pause() { this._stopWatch(); clearTimeout(this.failTimer); this.wantPlay = false; try { audioEl && audioEl.pause(); } catch {} this.yt && this.yt.pause(); }
  playFree() { if (this.kind === 'apple') { try { this.a.play(); } catch {} } else this.yt && this.yt.playFree(); } // after reveal, keep listening
  /** seconds into the YouTube video (clip editor); null while an Apple preview is the active source */
  currentTime() { return this.kind === 'apple' ? null : (this.yt ? this.yt.currentTime() : null); }
  destroy() { this._stopAll(); this._detach(); try { if (audioEl) { audioEl.removeAttribute('src'); audioEl.load(); } } catch {} this.yt && this.yt.destroy(); this.yt = null; }
}
