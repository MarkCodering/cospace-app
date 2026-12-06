// Peer-to-peer media: one RTCPeerConnection per friend (a full mesh), carrying
// microphone audio and, for whoever is presenting, their screen. Signalling
// rides on the room WebSocket. Negotiation follows the "perfect negotiation"
// pattern so either side can add or remove tracks at any time.

const SPEAK_THRESHOLD = 0.035;
const SPEAK_HOLD_MS = 350;

export class Rtc {
  /**
   * @param {object} o
   * @param {string} o.selfId
   * @param {RTCIceServer[]} o.iceServers
   * @param {(to: string, data: object) => void} o.signal
   * @param {(stream: MediaStream | null, peerId: string | null) => void} o.onScreen  remote screen appeared / went away
   * @param {() => void} o.onLocalScreenEnded  the browser's own "stop sharing" was used
   */
  constructor({ selfId, iceServers, signal, onScreen, onLocalScreenEnded }) {
    this.selfId = selfId;
    this.iceServers = iceServers;
    this.signal = signal;
    this.onScreen = onScreen;
    this.onLocalScreenEnded = onLocalScreenEnded;

    this.peers = new Map();
    this.presenter = null; // { id, streamId } as announced by the server
    this.micStream = null;
    this.micMuted = true;
    this.screenStream = null;
    this.shownScreen = null;

    this.audioCtx = null;
    this.meters = new Map(); // id -> { analyser, data, since }
    this.screenAudio = document.createElement('audio');
    this.screenAudio.autoplay = true;
  }

  // ------------------------------------------------------------- peers ---

  addPeer(id) {
    if (this.peers.has(id)) return;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    const peer = {
      id,
      pc,
      audio,
      polite: this.selfId > id, // exactly one side of each pair yields on collisions
      makingOffer: false,
      ignoreOffer: false,
      streams: new Map(),
      voice: null,
      screenSenders: [],
      queue: Promise.resolve(),
    };
    this.peers.set(id, peer);

    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.signal(id, { description: pc.localDescription });
      } catch (err) {
        console.warn('[rtc] offer failed', err);
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.signal(id, { candidate });
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') pc.restartIce();
    };
    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track]);
      peer.streams.set(stream.id, stream);
      stream.onremovetrack = () => {
        if (stream.getTracks().length === 0) peer.streams.delete(stream.id);
        this.#route();
      };
      track.onunmute = () => this.#route();
      this.#route();
    };

    // Bring a late joiner up to date with whatever we are already sending.
    if (this.micStream) for (const track of this.micStream.getTracks()) pc.addTrack(track, this.micStream);
    if (this.screenStream) this.#sendScreenTo(peer);
  }

  removePeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    this.meters.delete(id);
    peer.pc.ontrack = null;
    peer.pc.onnegotiationneeded = null;
    peer.pc.close();
    peer.audio.srcObject = null;
    this.#route();
  }

  handleSignal(from, data) {
    const peer = this.peers.get(from);
    if (!peer) return;
    // Descriptions and candidates must be applied strictly in arrival order.
    peer.queue = peer.queue
      .then(() => this.#applySignal(peer, data))
      .catch((err) => console.warn('[rtc] signalling error', err));
  }

  async #applySignal(peer, { description, candidate }) {
    const { pc } = peer;
    if (description) {
      const collision = description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
      peer.ignoreOffer = !peer.polite && collision;
      if (peer.ignoreOffer) return;
      await pc.setRemoteDescription(description);
      if (description.type === 'offer') {
        await pc.setLocalDescription();
        this.signal(peer.id, { description: pc.localDescription });
      }
    } else if (candidate) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        if (!peer.ignoreOffer) throw err;
      }
    }
  }

  // ----------------------------------------------------------- routing ---

  /** The server says who (if anyone) owns the big monitor. */
  setPresenter(presenter) {
    this.presenter = presenter;
    this.#route();
  }

  /** Decide, for every incoming stream, whether it is a voice or the shared screen. */
  #route() {
    let screen = null;
    let screenPeer = null;
    for (const peer of this.peers.values()) {
      let voice = null;
      for (const stream of peer.streams.values()) {
        const isScreen = this.presenter && this.presenter.id === peer.id && this.presenter.streamId === stream.id;
        if (isScreen) {
          if (stream.getVideoTracks().length) {
            screen = stream;
            screenPeer = peer.id;
          }
        } else if (stream.getAudioTracks().length) {
          voice = stream;
        }
      }
      if (peer.voice !== voice) {
        peer.voice = voice;
        peer.audio.srcObject = voice;
        if (voice) peer.audio.play().catch(() => {});
        this.#meter(peer.id, voice);
      }
    }
    if (screen !== this.shownScreen) {
      this.shownScreen = screen;
      // Tab or system audio that came along with the shared screen.
      this.screenAudio.srcObject = screen && screen.getAudioTracks().length ? screen : null;
      if (this.screenAudio.srcObject) this.screenAudio.play().catch(() => {});
      this.onScreen(screen, screenPeer);
    }
  }

  setPeerVolume(id, volume) {
    const peer = this.peers.get(id);
    if (peer) peer.audio.volume = Math.min(1, Math.max(0, volume));
  }

  // ---------------------------------------------------------------- mic ---

  /** Returns true when the microphone ends up live. Throws if permission is refused. */
  async setMic(on) {
    if (on && !this.micStream) {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      for (const track of this.micStream.getTracks()) {
        for (const peer of this.peers.values()) peer.pc.addTrack(track, this.micStream);
      }
      this.#meter(this.selfId, this.micStream);
    }
    this.micMuted = !on;
    if (this.micStream) for (const track of this.micStream.getTracks()) track.enabled = on;
    return on;
  }

  // ------------------------------------------------------------- screen ---

  /** Ask the browser for a screen, window or tab. Resolves with the captured stream. */
  async captureScreen() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30, max: 30 } },
      audio: true,
    });
    for (const track of stream.getVideoTracks()) {
      track.contentHint = 'detail'; // favour sharp text over smooth motion
      track.addEventListener('ended', () => {
        if (this.screenStream === stream) this.onLocalScreenEnded();
      });
    }
    return stream;
  }

  /** Start sending a captured screen to everyone. Call once the server granted the monitor. */
  startScreen(stream) {
    this.screenStream = stream;
    for (const peer of this.peers.values()) this.#sendScreenTo(peer);
  }

  #sendScreenTo(peer) {
    for (const track of this.screenStream.getTracks()) {
      peer.screenSenders.push(peer.pc.addTrack(track, this.screenStream));
    }
  }

  stopScreen() {
    const stream = this.screenStream;
    if (!stream) return;
    this.screenStream = null;
    for (const peer of this.peers.values()) {
      for (const sender of peer.screenSenders) {
        try {
          peer.pc.removeTrack(sender);
        } catch {
          /* connection already closed */
        }
      }
      peer.screenSenders = [];
    }
    for (const track of stream.getTracks()) track.stop();
  }

  // ----------------------------------------------------------- speaking ---

  #meter(id, stream) {
    this.meters.delete(id);
    if (!stream || !stream.getAudioTracks().length) return;
    try {
      this.audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      this.meters.set(id, { analyser, data: new Uint8Array(analyser.fftSize), since: 0 });
    } catch (err) {
      console.warn('[rtc] no level meter', err);
    }
  }

  /** Is this person (or `selfId` for us) audibly talking right now? */
  isSpeaking(id) {
    const meter = this.meters.get(id);
    if (!meter) return false;
    if (id === this.selfId && this.micMuted) return false;
    meter.analyser.getByteTimeDomainData(meter.data);
    let sum = 0;
    for (let i = 0; i < meter.data.length; i++) {
      const v = (meter.data[i] - 128) / 128;
      sum += v * v;
    }
    const now = performance.now();
    if (Math.sqrt(sum / meter.data.length) > SPEAK_THRESHOLD) meter.since = now;
    return now - meter.since < SPEAK_HOLD_MS;
  }

  dispose() {
    this.stopScreen();
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    if (this.micStream) for (const track of this.micStream.getTracks()) track.stop();
    this.micStream = null;
    this.screenAudio.srcObject = null;
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.meters.clear();
  }
}
