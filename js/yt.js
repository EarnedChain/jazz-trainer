// YouTube IFrame Player wrapper: plays a [start,end] window, audio-first (video covered until reveal).
let apiPromise = null;
export function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { apiPromise = null; reject(new Error('Could not load YouTube (offline?)')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function parseYouTubeUrl(url) {
  if (!url) return null;
  const s = url.trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s, start: null };
  let u; try { u = new URL(s); } catch { return null; }
  let id = null;
  if (/youtu\.be$/.test(u.hostname)) id = u.pathname.slice(1, 12);
  else if (/youtube(-nocookie)?\.com$/.test(u.hostname.replace(/^www\.|^m\.|^music\./, ''))) {
    id = u.searchParams.get('v') || (u.pathname.match(/\/(embed|shorts|live|v)\/([\w-]{11})/) || [])[2] || null;
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start');
  return { id, start: t ? parseTime(t) : null };
}
// "83", "1:23", "1m23s", "01:02:03"
export function parseTime(t) {
  if (t === null || t === undefined || t === '') return null;
  const s = String(t).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
  if (hms && (hms[1] || hms[2] || hms[3])) return (+hms[1] || 0) * 3600 + (+hms[2] || 0) * 60 + (+hms[3] || 0);
  const parts = s.split(':').map(Number);
  if (parts.some(isNaN)) return null;
  return parts.reduce((a, b) => a * 60 + b, 0);
}
export const fmtTime = (x) => { x = Math.max(0, Math.round(x || 0)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };

export class ClipPlayer {
  constructor(hostEl, { onError, onState } = {}) {
    this.host = hostEl; this.player = null; this.ready = false; this.clip = null; this.timer = null;
    this.onError = onError; this.onState = onState; this.pending = false;
  }
  async init(videoId, start, end) {
    const YT = await loadApi();
    if (this.player) return;
    const div = document.createElement('div'); this.host.appendChild(div);
    await new Promise((resolve) => {
      this.player = new YT.Player(div, {
        width: '100%', height: '100%', videoId,
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, fs: 0, iv_load_policy: 3, start: Math.floor(start || 0), end: Math.ceil(end || 0) || undefined, origin: location.origin },
        events: {
          onReady: () => { this.ready = true; resolve(); if (this.pending) { this.pending = false; this.play(); } },
          onError: (e) => this.onError && this.onError(e.data),
          onStateChange: (e) => this.onState && this.onState(e.data),
        },
      });
    });
  }
  async cue(clip) {
    this.clip = clip; this.stopWatch();
    if (!this.player) { await this.init(clip.videoId, clip.start, clip.end); return; }
    if (this.ready) this.player.cueVideoById({ videoId: clip.videoId, startSeconds: clip.start || 0, endSeconds: clip.end || undefined });
  }
  // call synchronously from a tap handler (iOS needs a user gesture)
  play() {
    if (!this.player || !this.ready) { this.pending = true; return false; }
    const c = this.clip;
    try {
      const cur = this.player.getVideoData && this.player.getVideoData().video_id;
      if (cur !== c.videoId) this.player.loadVideoById({ videoId: c.videoId, startSeconds: c.start || 0, endSeconds: c.end || undefined });
      else { this.player.seekTo(c.start || 0, true); this.player.playVideo(); }
    } catch (e) { console.warn(e); }
    this.watch();
    return true;
  }
  watch() {
    this.stopWatch();
    this.timer = setInterval(() => {
      try {
        const t = this.player.getCurrentTime();
        if (this.clip && this.clip.end && t >= this.clip.end) { this.player.pauseVideo(); this.stopWatch(); }
      } catch {}
    }, 200);
  }
  stopWatch() { clearInterval(this.timer); this.timer = null; }
  pause() { try { this.player && this.ready && this.player.pauseVideo(); } catch {} this.stopWatch(); }
  playFree() { try { this.stopWatch(); this.player.playVideo(); } catch {} } // after reveal, keep listening
  currentTime() { try { return this.player.getCurrentTime(); } catch { return null; } }
  destroy() { this.stopWatch(); try { this.player && this.player.destroy(); } catch {} this.player = null; this.ready = false; }
}
