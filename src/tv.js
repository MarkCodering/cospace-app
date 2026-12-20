// The TV: one player per person, all following the same remote.
//
// The room server holds what is on and where the playhead is. Every browser
// runs its own player (YouTube, Vimeo, Twitch or a plain <video>) and keeps it
// lined up with that. Nothing is streamed between friends, so it looks as good
// for the tenth person as for the first.

import { mediaLabel } from '../shared/media.js';

const LAYER = { w: 1280, h: 720 };

// How far a player may wander from the room's playhead before it is pulled back.
const TOLERANCE = { youtube: 1.5, vimeo: 1.5, 'twitch-vod': 2.5, file: 0.7 };

const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(
      src,
      new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = src;
        tag.async = true;
        tag.onload = () => resolve();
        tag.onerror = () => {
          scripts.delete(src);
          reject(new Error(`could not load ${src}`));
        };
        document.head.append(tag);
      }),
    );
  }
  return scripts.get(src);
}

// ------------------------------------------------------------- players ---
// Each one wraps a service behind the same few methods. `events` is
// { ready(), state(), ended(), error(reason) }.

let youtubeApi;
function loadYouTube() {
  youtubeApi ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const earlier = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      earlier?.();
      resolve(window.YT);
    };
    loadScript('https://www.youtube.com/iframe_api').catch((err) => {
      youtubeApi = undefined;
      reject(err);
    });
  });
  return youtubeApi;
}

class YouTubePlayer {
  constructor(host, item, startAt, events) {
    this.ready = false;
    this.state = -1;
    this.gone = false;
    this.mount = document.createElement('div');
    host.append(this.mount);
    loadYouTube().then(
      (YT) => {
        if (this.gone) return;
        this.player = new YT.Player(this.mount, {
          width: '100%',
          height: '100%',
          videoId: item.id,
          host: 'https://www.youtube-nocookie.com',
          playerVars: { autoplay: 0, controls: 1, playsinline: 1, rel: 0, iv_load_policy: 3, start: Math.floor(startAt), origin: location.origin },
          events: {
            onReady: () => {
              if (this.gone) return;
              this.ready = true;
              events.ready();
            },
            onStateChange: ({ data }) => {
              this.state = data;
              if (data === 0) events.ended();
              events.state();
            },
            // 2: bad id, 5: player trouble, 100: gone or private, 101/150: owner disabled embedding
            onError: ({ data }) => events.error(data === 101 || data === 150 ? 'no-embed' : data === 100 || data === 2 ? 'missing' : 'failed'),
          },
        });
      },
      () => events.error('unreachable'),
    );
  }

  /** Playing, or buffering on the way to playing. */
  get playing() {
    return this.state === 1 || this.state === 3;
  }
  play() {
    this.player.playVideo();
  }
  pause() {
    this.player.pauseVideo();
  }
  seek(t) {
    this.player.seekTo(t, true);
  }
  time() {
    return this.player.getCurrentTime?.() ?? 0;
  }
  duration() {
    return this.player.getDuration?.() ?? 0;
  }
  title() {
    return this.player.getVideoData?.()?.title ?? '';
  }
  setVolume(v) {
    this.player.setVolume?.(Math.round(v * 100));
  }
  setMuted(muted) {
    if (muted) this.player.mute?.();
    else this.player.unMute?.();
  }
  setTheater() {}
  destroy() {
    this.gone = true;
    try {
      this.player?.destroy();
    } catch {
      /* the iframe was already torn down */
    }
    this.mount.remove();
  }
}

class VimeoPlayer {
  constructor(host, item, startAt, events) {
    this.ready = false;
    this.playing = false;
    this.gone = false;
    this.clock = { t: startAt, at: performance.now() };
    this.length = 0;
    this.name = '';
    const q = new URLSearchParams({ dnt: '1', autoplay: '0', playsinline: '1', title: '0', byline: '0', portrait: '0' });
    if (item.h) q.set('h', item.h);
    this.frame = document.createElement('iframe');
    this.frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    this.frame.src = `https://player.vimeo.com/video/${item.id}?${q}`;
    host.append(this.frame);
    loadScript('https://player.vimeo.com/api/player.js').then(
      () => {
        if (this.gone) return;
        const p = (this.player = new window.Vimeo.Player(this.frame));
        const setPlaying = (on) => () => {
          this.clock = { t: this.time(), at: performance.now() };
          this.playing = on;
          events.state();
        };
        p.on('play', setPlaying(true));
        p.on('pause', setPlaying(false));
        p.on('timeupdate', ({ seconds, duration }) => {
          this.clock = { t: seconds, at: performance.now() };
          this.length = duration;
        });
        p.on('ended', () => {
          this.playing = false;
          events.ended();
        });
        p.on('error', () => events.error('failed'));
        p.ready().then(
          () => {
            if (this.gone) return;
            this.ready = true;
            p.getDuration().then((d) => (this.length = d), () => {});
            p.getVideoTitle().then((t) => (this.name = t ?? ''), () => {});
            events.ready();
          },
          () => events.error('missing'),
        );
      },
      () => events.error('unreachable'),
    );
  }

  #quiet(promise) {
    promise?.catch?.(() => {});
  }
  play() {
    this.#quiet(this.player.play());
  }
  pause() {
    this.#quiet(this.player.pause());
  }
  seek(t) {
    this.clock = { t, at: performance.now() };
    this.#quiet(this.player.setCurrentTime(t));
  }
  time() {
    return this.clock.t + (this.playing ? (performance.now() - this.clock.at) / 1000 : 0);
  }
  duration() {
    return this.length;
  }
  title() {
    return this.name;
  }
  setVolume(v) {
    this.#quiet(this.player.setVolume(v));
  }
  setMuted(muted) {
    this.#quiet(this.player.setMuted(muted));
  }
  setTheater() {}
  destroy() {
    this.gone = true;
    this.#quiet(this.player?.unload?.());
    this.frame.remove();
  }
}

class TwitchPlayer {
  constructor(host, item, startAt, events) {
    this.ready = false;
    this.playing = false;
    this.gone = false;
    this.mount = document.createElement('div');
    this.mount.className = 'tv-fill';
    host.append(this.mount);
    loadScript('https://player.twitch.tv/js/embed/v1.js').then(
      () => {
        if (this.gone) return;
        const T = window.Twitch.Player;
        const s = Math.floor(startAt);
        const p = (this.player = new T(this.mount, {
          width: '100%',
          height: '100%',
          parent: [location.hostname],
          autoplay: false,
          muted: false,
          ...(item.kind === 'twitch' ? { channel: item.id } : { video: item.id, time: `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m${s % 60}s` }),
        }));
        p.addEventListener(T.READY, () => {
          if (this.gone) return;
          this.ready = true;
          events.ready();
        });
        const setPlaying = (on) => () => {
          this.playing = on;
          events.state();
        };
        p.addEventListener(T.PLAYING, setPlaying(true));
        p.addEventListener(T.PAUSE, setPlaying(false));
        p.addEventListener(T.OFFLINE, () => events.error('offline'));
        p.addEventListener(T.ENDED, () => {
          this.playing = false;
          events.ended();
        });
      },
      () => events.error('unreachable'),
    );
  }

  play() {
    this.player.play();
  }
  pause() {
    this.player.pause();
  }
  seek(t) {
    this.player.seek(t);
  }
  time() {
    return this.player.getCurrentTime?.() ?? 0;
  }
  duration() {
    const d = this.player.getDuration?.() ?? 0;
    return Number.isFinite(d) ? d : 0;
  }
  title() {
    return '';
  }
  setVolume(v) {
    this.player.setVolume?.(v);
  }
  setMuted(muted) {
    this.player.setMuted?.(muted);
  }
  setTheater() {}
  destroy() {
    this.gone = true;
    this.mount.remove();
  }
}

class FilePlayer {
  constructor(host, item, startAt, events) {
    this.ready = false;
    const v = (this.video = document.createElement('video'));
    v.playsInline = true;
    v.preload = 'auto';
    v.src = item.url;
    v.addEventListener(
      'loadedmetadata',
      () => {
        this.ready = true;
        if (startAt > 0.5) v.currentTime = startAt;
        events.ready();
      },
      { once: true },
    );
    for (const type of ['play', 'pause', 'waiting', 'playing']) v.addEventListener(type, () => events.state());
    v.addEventListener('ended', () => events.ended());
    v.addEventListener('error', () => events.error('failed'));
    host.append(v);
  }

  get playing() {
    return !this.video.paused && !this.video.ended;
  }
  play() {
    this.video.play().catch(() => {});
  }
  pause() {
    this.video.pause();
  }
  seek(t) {
    this.video.currentTime = t;
  }
  time() {
    return this.video.currentTime;
  }
  duration() {
    return Number.isFinite(this.video.duration) ? this.video.duration : 0;
  }
  title() {
    return '';
  }
  setVolume(v) {
    this.video.volume = v;
  }
  setMuted(muted) {
    this.video.muted = muted;
  }
  setTheater(on) {
    this.video.controls = on;
  }
  destroy() {
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
  }
}

const PLAYERS = { youtube: YouTubePlayer, vimeo: VimeoPlayer, twitch: TwitchPlayer, 'twitch-vod': TwitchPlayer, file: FilePlayer };

const PROBLEMS = {
  'no-embed': 'Whoever posted this video does not allow it to play outside YouTube. Try another link.',
  missing: 'This video is private or no longer exists. Try another link.',
  offline: 'This channel is not live right now.',
  unreachable: 'The player could not be loaded. Check your connection, or whether this site is blocked on your network.',
  failed: 'This video would not play here. Try another link.',
};

// ---------------------------------------------------------- controller ---

export class Tv {
  /**
   * @param {object} o
   * @param {HTMLElement} o.layer  the element that sits behind the canvas, inside the screen
   * @param {(op: object) => void} o.send  tell the room about something done with the remote
   * @param {() => void} o.onChange  something the remote panel shows has changed
   */
  constructor({ layer, send, onChange }) {
    this.layer = layer;
    this.host = layer.querySelector('.tv-host');
    this.note = layer.querySelector('.tv-note');
    this.send = send;
    this.onChange = onChange;

    /** What the room says is on: { item, playing, pos, at, queue } */
    this.state = { item: null, playing: false, pos: 0, at: 0, queue: [] };
    this.player = null;
    this.playerKey = null;
    this.problem = null;
    this.needsSound = false; // the browser only let us start muted
    this.theater = false;
    this.shown = false;

    this.clockOffset = null; // server clock minus ours
    this.volume = 0.8;
    this.gain = 1;
    this.appliedVolume = -1;

    this.quietUntil = 0; // player events before then are echoes of our own commands
    this.generation = 0; // counts players built, so a replaced one's events are ignored
    this.retries = 0; // restarts of the current video after a stall
    this.retryTimer = 0;
    this.readyAt = 0;
    this.lastSeen = null; // { t, at, playing } from the previous tick, to spot scrubbing
    this.nudgeAt = 0;
    this.tickClock = 0;
  }

  // ------------------------------------------------------------ state ---

  /** Every message from the server carries its clock; the freshest sample wins. */
  noteClock(serverNow) {
    if (typeof serverNow !== 'number') return;
    const sample = serverNow - Date.now();
    // Delay on the wire only ever makes a sample too small, so keep the largest.
    this.clockOffset = this.clockOffset === null ? sample : Math.max(this.clockOffset, sample);
  }

  get item() {
    return this.state.item;
  }

  /** Where the room's playhead is right now, in seconds. */
  position() {
    const s = this.state;
    if (!s.item) return 0;
    if (!s.playing) return s.pos;
    return Math.max(0, s.pos + (Date.now() + (this.clockOffset ?? 0) - s.at) / 1000);
  }

  /** The room's TV changed (or we just walked in). `snapshot` may be null. */
  apply(snapshot) {
    const next = snapshot ?? { item: null, playing: false, pos: 0, at: 0, queue: [] };
    this.state = next;
    const key = next.item?.key ?? null;
    if (key !== this.playerKey) this.#swapPlayer(next.item);
    else this.#reconcile(true);
    this.onChange();
  }

  /** `retry` rebuilds the player for the same item after it stalled. */
  #swapPlayer(item, retry = false) {
    clearTimeout(this.retryTimer);
    if (!retry) this.retries = 0;
    const generation = ++this.generation;
    this.player?.destroy();
    this.player = null;
    this.playerKey = item?.key ?? null;
    this.problem = null;
    this.needsSound = false;
    this.lastSeen = null;
    this.appliedVolume = -1;
    this.host.replaceChildren();
    this.#setNote(item ? 'Tuning in…' : '');
    if (!item) return;

    const key = item.key;
    const mine = () => this.generation === generation;
    const Player = PLAYERS[item.kind];
    this.player = new Player(this.host, item, this.position(), {
      ready: () => {
        if (!mine()) return;
        this.#setNote('');
        this.player.setTheater(this.theater);
        this.#applyVolume();
        this.#reconcile(true);
        this.nudgeAt = performance.now() + 3500;
        this.readyAt = performance.now();
        this.onChange();
      },
      state: () => {
        if (!mine()) return;
        this.#shareTitle();
        this.#fromNativeControls();
        this.onChange();
      },
      ended: () => {
        if (mine()) this.send({ op: 'ended', key });
      },
      error: (reason) => {
        if (!mine()) return;
        // A stall part way through is usually the connection: start the player
        // again where the room is, twice, before giving up on the video.
        if (reason === 'failed' && this.retries < 2) {
          this.retries += 1;
          this.#setNote('That stalled. Trying again…');
          this.retryTimer = setTimeout(() => mine() && this.#swapPlayer(item, true), 2500);
          return;
        }
        this.problem = PROBLEMS[reason] ?? PROBLEMS.failed;
        this.#setNote(this.problem);
        this.onChange();
      },
    });
  }

  #setNote(text) {
    this.note.textContent = text;
    this.note.hidden = !text;
  }

  // ------------------------------------------------------------- sync ---

  /** Line the player up with the room. `force` also re-sends play/pause. */
  #reconcile(force = false) {
    const p = this.player;
    const s = this.state;
    if (!p?.ready || !s.item) return;
    const now = performance.now();
    let moved = false;
    if (!s.item.live) {
      const want = this.position();
      const drift = Math.abs(p.time() - want);
      if (drift > (s.playing ? (TOLERANCE[s.item.kind] ?? 1.5) : 0.4)) {
        p.seek(want);
        moved = true;
      }
    }
    if (moved || force || p.playing !== s.playing) {
      if (s.playing) p.play();
      else p.pause();
      // After catching up on our own, give a slow connection time to buffer
      // before correcting again, or it would never get to play.
      this.quietUntil = now + (moved && !force ? 5000 : 1500);
      this.lastSeen = null;
    }
  }

  /** Call a few times a second. */
  tick(dt) {
    this.tickClock += dt;
    const p = this.player;
    if (!p?.ready || !this.state.item) return;
    const now = performance.now();
    const every = this.theater ? 0.5 : 2;
    if (this.tickClock < every) return;
    this.tickClock = 0;

    // In theater mode the service's own controls are in reach. A jump in the
    // playhead that we did not ask for is the viewer scrubbing: take it to the room.
    const t = p.time();
    if (this.theater && !this.state.item.live && this.lastSeen && now > this.quietUntil) {
      const expected = this.lastSeen.t + (this.lastSeen.playing ? (now - this.lastSeen.at) / 1000 : 0);
      if (Math.abs(t - expected) > 2.5) {
        this.send({ op: 'seek', pos: t });
        this.quietUntil = now + 1500;
        this.lastSeen = { t, at: now, playing: p.playing };
        return;
      }
    }
    this.lastSeen = { t, at: now, playing: p.playing };

    if (now > this.quietUntil) this.#reconcile();
    this.#shareTitle();

    // The room is playing but this browser refused to start with sound:
    // start muted instead and offer a button.
    if (this.state.playing && !p.playing && this.nudgeAt && now > this.nudgeAt && !this.needsSound) {
      this.needsSound = true;
      p.setMuted(true);
      p.play();
      this.quietUntil = now + 1500;
      this.onChange();
    }
    if (p.playing) this.nudgeAt = 0;
    if (p.playing && now - this.readyAt > 30000) this.retries = 0; // it has settled
  }

  /** Play and pause pressed on the player itself (theater mode) count as the remote. */
  #fromNativeControls() {
    const p = this.player;
    if (!this.theater || !p?.ready || performance.now() < this.quietUntil) return;
    if (p.playing === this.state.playing) return;
    this.send({ op: p.playing ? 'play' : 'pause', pos: p.time() });
    this.quietUntil = performance.now() + 1500;
  }

  /** The first player to learn the real title tells the room. */
  #shareTitle() {
    const item = this.state.item;
    if (!item || item.title || !this.player?.ready) return;
    const title = this.player.title();
    if (!title) return;
    item.title = title;
    this.send({ op: 'title', key: item.key, title });
  }

  // ----------------------------------------------------------- remote ---

  toggle() {
    if (!this.state.item) return;
    const pos = this.player?.ready && !this.state.item.live ? this.player.time() : undefined;
    this.send(this.state.playing ? { op: 'pause', pos } : { op: 'play' });
  }

  seekTo(seconds) {
    if (!this.state.item || this.state.item.live) return;
    const end = this.duration();
    this.send({ op: 'seek', pos: Math.max(0, end ? Math.min(end - 1, seconds) : seconds) });
  }

  skip(seconds) {
    this.seekTo(this.position() + seconds);
  }

  duration() {
    return this.player?.ready ? this.player.duration() || 0 : 0;
  }

  /** What the remote panel should show. */
  view() {
    const { item, playing, queue } = this.state;
    return {
      item,
      queue,
      playing,
      title: item ? item.title || mediaLabel(item) : '',
      position: this.position(),
      duration: this.duration(),
      loading: Boolean(item) && !this.player?.ready && !this.problem,
      problem: this.problem,
      needsSound: this.needsSound,
    };
  }

  // ------------------------------------------------------------ sound ---

  setVolume(volume) {
    this.volume = Math.min(1, Math.max(0, volume));
    this.#applyVolume();
  }

  /** 0..1: how much of the TV reaches you where you stand. */
  setGain(gain) {
    this.gain = gain;
    this.#applyVolume();
  }

  #applyVolume() {
    const v = Math.round(this.volume * this.gain * 100) / 100;
    if (!this.player?.ready || v === this.appliedVolume) return;
    this.appliedVolume = v;
    this.player.setVolume(v);
  }

  /** Call from a click: browsers only allow sound to start from one. */
  turnSoundOn() {
    if (!this.player?.ready) return;
    this.needsSound = false;
    this.player.setMuted(false);
    this.appliedVolume = -1;
    this.#applyVolume();
    if (this.state.playing) this.player.play();
    this.quietUntil = performance.now() + 1500;
    this.onChange();
  }

  // ------------------------------------------------------------- page ---

  /** Show or hide the element behind the screen. */
  setShown(shown) {
    if (this.shown === shown) return;
    this.shown = shown;
    this.layer.hidden = !shown;
  }

  /** Lay the element over the screen; `transform` comes from Monitor.layerTransform. */
  place(transform) {
    if (this.shown && !this.theater) this.layer.style.transform = transform;
  }

  /** Theater mode: the player fills the window, with its own controls in reach. */
  setTheater(on) {
    if (this.theater === on) return;
    this.theater = on;
    this.layer.classList.toggle('theater', on);
    if (on) this.layer.style.transform = '';
    this.player?.ready && this.player.setTheater(on);
    this.lastSeen = null;
    this.tickClock = 0;
  }

  get size() {
    return LAYER;
  }
}
