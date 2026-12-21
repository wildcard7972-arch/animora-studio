import { formatTimecode, escapeHtml } from '../core/utils.js';

export const TIMELINE_TRACKS = [
  { id: 'shots', label: 'Shots / Scenes', color: '#38bdf8' },
  { id: 'characters', label: 'Characters', color: '#f472b6' },
  { id: 'animations', label: 'Animations', color: '#a78bfa' },
  { id: 'camera', label: 'Camera', color: '#fbbf24' },
  { id: 'lighting', label: 'Lighting & FX', color: '#fb7185' },
  { id: 'dialogue', label: 'Dialogue / Lip-Sync', color: '#34d399' },
  { id: 'audio', label: 'Music & SFX', color: '#60a5fa' }
];

export function renderTimeline(container, project, callbacks = {}) {
  if (!container || !project) return;
  const shots = project.shots || [];
  const zoom = project.timeline?.zoom || 1;
  const pxPerSec = 26 * zoom;
  const totalDur = Math.max(10, shots.reduce((acc, s) => acc + (s.duration || 3), 0));
  const currentTime = project.timeline?.currentTime || 0;

  let clipsHtml = '';
  let cursor = 0;
  for (const shot of shots) {
    const dur = shot.duration || 3.5;
    const left = cursor * pxPerSec;
    const width = Math.max(46, dur * pxPerSec - 2);
    const active = shot.id === project.selectedShotId ? 'active' : '';
    const charCount = shot.characterPlacements?.length || 0;
    const firstAnim = shot.characterPlacements?.[0]?.animation || 'idle';

    clipsHtml += `
      <div class="tl-shot-col ${active}" data-shot-id="${shot.id}" style="left:${left}px;width:${width}px;">
        <div class="tl-clip tl-clip-shot" title="${escapeHtml(shot.title)}">S${shot.sceneNumber}.${shot.shotNumber} (${dur}s)</div>
        <div class="tl-clip tl-clip-char">${charCount} char(s)</div>
        <div class="tl-clip tl-clip-anim">${escapeHtml(firstAnim)}</div>
        <div class="tl-clip tl-clip-cam">${escapeHtml(shot.cameraAngle)} / ${escapeHtml(shot.cameraMovement)}</div>
        <div class="tl-clip tl-clip-light">${escapeHtml(shot.environment)}</div>
        <div class="tl-clip tl-clip-dial">${shot.dialogue ? escapeHtml(shot.dialogue.characterName) : '—'}</div>
        <div class="tl-clip tl-clip-sfx">${(shot.soundEffects || []).length ? escapeHtml(shot.soundEffects[0]) : 'BGM'}</div>
      </div>
    `;
    cursor += dur;
  }

  if (shots.length === 0) {
    clipsHtml = `<div class="tl-empty">No shots yet. Paste a script in AI Script Studio and press GENERATE EPISODE, or add a shot manually.</div>`;
  }

  const playheadLeft = currentTime * pxPerSec;

  container.innerHTML = `
    <div class="tl-toolbar">
      <div class="tl-controls">
        <button class="btn-icon" id="tl-step-back" title="Step -1 Frame">⏮</button>
        <button class="btn-icon btn-primary" id="tl-play-toggle" title="Play / Pause">${project.timeline?.playing ? '⏸' : '▶'}</button>
        <button class="btn-icon" id="tl-step-fwd" title="Step +1 Frame">⏭</button>
        <span class="tl-timecode">${formatTimecode(currentTime)} / ${formatTimecode(totalDur)}</span>
      </div>
      <div class="tl-controls">
        <button class="btn-xs" id="tl-zoom-out">−</button>
        <span class="tl-zoom-label">${zoom.toFixed(1)}x</span>
        <button class="btn-xs" id="tl-zoom-in">+</button>
        <button class="btn-xs" id="tl-add-shot">+ Shot</button>
        <button class="btn-xs" id="tl-dup-shot">Dup</button>
        <button class="btn-xs btn-danger" id="tl-del-shot">Del</button>
      </div>
    </div>
    <div class="tl-body">
      <div class="tl-labels">
        ${TIMELINE_TRACKS.map((t) => `<div class="tl-track-label" style="border-left:3px solid ${t.color}">${t.label}</div>`).join('')}
      </div>
      <div class="tl-scroll" id="tl-scroll-area">
        <div class="tl-tracks" style="width:${Math.max(480, totalDur * pxPerSec + 60)}px">
          ${clipsHtml}
          <div class="tl-playhead" style="left:${playheadLeft}px"></div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#tl-play-toggle')?.addEventListener('click', () => callbacks.onTogglePlay?.());
  container.querySelector('#tl-step-back')?.addEventListener('click', () => callbacks.onStepFrame?.(-1));
  container.querySelector('#tl-step-fwd')?.addEventListener('click', () => callbacks.onStepFrame?.(1));
  container.querySelector('#tl-zoom-in')?.addEventListener('click', () => callbacks.onZoom?.(0.25));
  container.querySelector('#tl-zoom-out')?.addEventListener('click', () => callbacks.onZoom?.(-0.25));
  container.querySelector('#tl-add-shot')?.addEventListener('click', () => callbacks.onAddShot?.());
  container.querySelector('#tl-dup-shot')?.addEventListener('click', () => callbacks.onDuplicateShot?.());
  container.querySelector('#tl-del-shot')?.addEventListener('click', () => callbacks.onDeleteShot?.());

  container.querySelectorAll('.tl-shot-col').forEach((el) => {
    el.addEventListener('click', () => {
      callbacks.onSelectShot?.(el.dataset.shotId);
    });
  });

  container.querySelector('#tl-scroll-area')?.addEventListener('click', (e) => {
    if (e.target.closest('.tl-shot-col')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left + e.currentTarget.scrollLeft;
    const time = Math.max(0, Math.min(totalDur, x / pxPerSec));
    callbacks.onSeek?.(time);
  });
}
