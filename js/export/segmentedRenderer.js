import { db } from '../core/db.js';
import { audioStudio } from '../audio/audioStudio.js';

export const RESOLUTION_PRESETS = {
  '480p': { width: 854, height: 480, bitrate: 1_500_000, label: '480p SD (Fastest Mobile)' },
  '720p': { width: 1280, height: 720, bitrate: 3_000_000, label: '720p HD (Recommended)' },
  '1080p': { width: 1920, height: 1080, bitrate: 5_500_000, label: '1080p Full HD' },
  '4k': { width: 3840, height: 2160, bitrate: 12_000_000, label: '4K UHD (High-End Devices Only)' }
};

export function detectSupportedVideoFormats() {
  const candidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 + AAC)' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4 (Browser Default)' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM (Standard)' }
  ];

  const supported = [];
  if (typeof MediaRecorder === 'undefined') {
    return { supported: [], mp4Supported: false, webmSupported: false };
  }

  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        supported.push(c);
      }
    } catch (_) {}
  }

  return {
    supported,
    mp4Supported: supported.some((s) => s.ext === 'mp4'),
    webmSupported: supported.some((s) => s.ext === 'webm'),
    best: supported[0] || null
  };
}

export class SegmentedRenderer {
  constructor(viewport) {
    this.viewport = viewport;
    this.cancelled = false;
    this.isRendering = false;
  }

  cancel() {
    this.cancelled = true;
  }

  async renderEpisodeSegmented(project, characters, options = {}, onProgress) {
    if (this.isRendering) throw new Error('Render already in progress');
    const shots = project.shots || [];
    if (shots.length === 0) throw new Error('No shots to render');

    const formatInfo = detectSupportedVideoFormats();
    if (!formatInfo.best) {
      throw new Error('MediaRecorder video encoding is not supported in this browser.');
    }

    const chosenMime = options.mimeType && MediaRecorder.isTypeSupported(options.mimeType)
      ? options.mimeType
      : formatInfo.best.mime;
    const resPreset = RESOLUTION_PRESETS[options.resolution || '720p'] || RESOLUTION_PRESETS['720p'];
    const fps = Number(options.fps || 24);
    const resume = options.resume !== false;

    this.cancelled = false;
    this.isRendering = true;

    const existing = await db.getRenderedShotsForProject(project.id);
    const existingMap = new Map(existing.map((e) => [e.shotId, e]));

    const completedIds = [];
    const failedIds = [];
    let totalBytes = 0;

    // Resize canvas temporarily to target export resolution
    const prevW = this.viewport.canvas.width;
    const prevH = this.viewport.canvas.height;
    this.viewport.renderer.setSize(resPreset.width, resPreset.height, false);
    this.viewport.camera.aspect = resPreset.width / resPreset.height;
    this.viewport.camera.updateProjectionMatrix();

    try {
      for (let i = 0; i < shots.length; i++) {
        if (this.cancelled) break;
        const shot = shots[i];

        if (resume && existingMap.has(shot.id)) {
          const cached = existingMap.get(shot.id);
          completedIds.push(shot.id);
          totalBytes += cached.size || 0;
          onProgress?.({
            currentIndex: i + 1,
            totalShots: shots.length,
            shot,
            status: 'skipped-cached',
            completedCount: completedIds.length,
            failedCount: failedIds.length,
            totalBytes
          });
          continue;
        }

        onProgress?.({
          currentIndex: i + 1,
          totalShots: shots.length,
          shot,
          status: 'rendering',
          completedCount: completedIds.length,
          failedCount: failedIds.length,
          totalBytes
        });

        try {
          const blob = await this._renderSingleShot(
            shot,
            project,
            characters,
            { fps, bitrate: resPreset.bitrate, mimeType: chosenMime, includeAudio: options.includeAudio !== false }
          );
          await db.saveRenderedShot(project.id, shot.id, blob, {
            shotNumber: shot.shotNumber,
            title: shot.title,
            duration: shot.duration
          });
          completedIds.push(shot.id);
          totalBytes += blob.size;
        } catch (err) {
          console.error(`Shot ${shot.shotNumber} render failed:`, err);
          failedIds.push(shot.id);
        }

        onProgress?.({
          currentIndex: i + 1,
          totalShots: shots.length,
          shot,
          status: failedIds.includes(shot.id) ? 'failed' : 'completed',
          completedCount: completedIds.length,
          failedCount: failedIds.length,
          totalBytes
        });
      }
    } finally {
      this.isRendering = false;
      this.viewport.resize();
    }

    return {
      cancelled: this.cancelled,
      completedIds,
      failedIds,
      totalShots: shots.length,
      totalBytes,
      mimeType: chosenMime
    };
  }

  async _renderSingleShot(shot, project, characters, { fps, bitrate, mimeType, includeAudio }) {
    await this.viewport.loadShot(shot, project, characters);

    const canvasStream = this.viewport.canvas.captureStream(fps);
    const tracks = [...canvasStream.getVideoTracks()];
    if (includeAudio) {
      const audioStream = audioStudio.getExportAudioStream();
      if (audioStream) {
        audioStream.getAudioTracks().forEach((t) => tracks.push(t));
      }
    }
    const combinedStream = new MediaStream(tracks);
    const chunks = [];

    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: bitrate
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const duration = Math.max(0.8, shot.duration || 3.5);
    const stepDt = 1 / fps;

    return new Promise((resolve, reject) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        resolve(blob);
      };
      recorder.onerror = (e) => reject(e.error || new Error('MediaRecorder error'));

      recorder.start(250);

      let elapsed = 0;
      const intervalMs = Math.max(16, Math.floor(1000 / fps));
      const timer = setInterval(() => {
        if (this.cancelled || elapsed >= duration) {
          clearInterval(timer);
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        this.viewport.renderAtTime(elapsed, stepDt);
        elapsed += stepDt;
      }, intervalMs);
    });
  }
}
