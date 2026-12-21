import { db } from '../core/db.js';
import { uid } from '../core/utils.js';

export const BGM_PRESETS = [
  { id: 'retro-synth-mystery', name: "Retro Synth '85 (Mystery Arpeggio)" },
  { id: 'tense-pulse', name: 'Tense Sub-Bass Pulse' },
  { id: 'warm-nostalgia', name: 'Warm Analog Pad' },
  { id: 'none', name: 'Silent / Custom Audio Only' }
];

export const BUILTIN_SFX = [
  'thunder-rumble',
  'radio-static',
  'synth-drone',
  'geiger-clicks',
  'door-creak',
  'footsteps-twigs',
  'rain-ambience'
];

export class AudioStudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.dialogueGain = null;
    this.streamDest = null;

    this._bgmInterval = null;
    this._bgmPlaying = false;
    this._recorder = null;
    this._recChunks = [];
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.bgmGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.dialogueGain = this.ctx.createGain();

    this.bgmGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.dialogueGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    if (this.ctx.createMediaStreamDestination) {
      this.streamDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.streamDest);
    }
    return this.ctx;
  }

  setVolumes({ master = 0.9, bgm = 0.45, dialogue = 1.0, sfx = 0.75 } = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.bgmGain.gain.setTargetAtTime(bgm, now, 0.05);
    this.dialogueGain.gain.setTargetAtTime(dialogue, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.05);
  }

  startBGM(preset = 'retro-synth-mystery') {
    this.stopBGM();
    if (preset === 'none') return;
    this.ensureContext();
    this._bgmPlaying = true;

    const notes = preset === 'warm-nostalgia'
      ? [220, 277.18, 329.63, 440, 329.63, 277.18]
      : preset === 'tense-pulse'
        ? [110, 110, 116.54, 110, 130.81, 110]
        : [130.81, 155.56, 196.0, 233.08, 196.0, 155.56]; // C minor '85 arpeggio

    let step = 0;
    const playStep = () => {
      if (!this._bgmPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = preset === 'warm-nostalgia' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(notes[step % notes.length], now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(preset === 'tense-pulse' ? 420 : 950, now);

      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.16, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.44);
      step++;
    };

    playStep();
    this._bgmInterval = setInterval(playStep, 320);
  }

  stopBGM() {
    this._bgmPlaying = false;
    if (this._bgmInterval) {
      clearInterval(this._bgmInterval);
      this._bgmInterval = null;
    }
  }

  playSFX(sfxId) {
    this.ensureContext();
    const now = this.ctx.currentTime;

    if (sfxId === 'thunder-rumble' || sfxId === 'radio-static' || sfxId === 'rain-ambience') {
      const dur = sfxId === 'thunder-rumble' ? 1.8 : 0.9;
      const bufferSize = Math.floor(this.ctx.sampleRate * dur);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (sfxId === 'thunder-rumble' ? Math.exp(-i / (bufferSize * 0.45)) : 0.4);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = sfxId === 'thunder-rumble' ? 'lowpass' : 'bandpass';
      filter.frequency.value = sfxId === 'thunder-rumble' ? 180 : 1800;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
      return;
    }

    // Tone-based SFX (synth-drone, geiger-clicks, door-creak, footsteps)
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (sfxId === 'geiger-clicks') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(1400, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(sfxId === 'door-creak' ? 240 : 68, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.8);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.9);
    }
  }

  async importAudioFile(file, trackType = 'dialogue') {
    const arrayBuffer = await file.arrayBuffer();
    const ctx = this.ensureContext();
    let duration = 3.0;
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      duration = Number(decoded.duration.toFixed(2));
    } catch (_) {}

    const clip = {
      id: uid('aud'),
      name: file.name,
      trackType,
      mimeType: file.type || 'audio/mpeg',
      duration,
      fadeIn: 0.1,
      fadeOut: 0.1,
      trimStart: 0,
      trimEnd: duration,
      volume: 1.0,
      buffer: arrayBuffer,
      createdAt: Date.now()
    };
    await db.saveAudioClip(clip);
    return clip;
  }

  async playSavedClip(clipId, volume = 1.0) {
    const clip = await db.getAudioClip(clipId);
    if (!clip || !clip.buffer) return;
    const ctx = this.ensureContext();
    const decoded = await ctx.decodeAudioData(clip.buffer.slice(0));
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(clip.trackType === 'bgm' ? this.bgmGain : clip.trackType === 'sfx' ? this.sfxGain : this.dialogueGain);
    const start = clip.trimStart || 0;
    const dur = Math.max(0.1, (clip.trimEnd || decoded.duration) - start);
    src.start(0, start, dur);
  }

  async startVoiceRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone recording is not supported on this browser/context.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this._recChunks = [];
    this._recorder = new MediaRecorder(stream);
    this._recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this._recChunks.push(e.data);
    };
    this._recorder.start();
    return true;
  }

  stopVoiceRecording(name = 'Voice Recording') {
    return new Promise((resolve, reject) => {
      if (!this._recorder) return reject(new Error('No active recording'));
      this._recorder.onstop = async () => {
        const blob = new Blob(this._recChunks, { type: this._recorder.mimeType || 'audio/webm' });
        this._recorder.stream.getTracks().forEach((t) => t.stop());
        const buf = await blob.arrayBuffer();
        const clip = {
          id: uid('voice'),
          name: `${name} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
          trackType: 'dialogue',
          mimeType: blob.type,
          duration: 3.0,
          fadeIn: 0.05,
          fadeOut: 0.05,
          volume: 1.0,
          buffer: buf,
          createdAt: Date.now()
        };
        await db.saveAudioClip(clip);
        this._recorder = null;
        resolve(clip);
      };
      this._recorder.stop();
    });
  }

  getExportAudioStream() {
    this.ensureContext();
    return this.streamDest ? this.streamDest.stream : null;
  }
}

export const audioStudio = new AudioStudio();
