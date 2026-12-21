import { store, QUALITY_PRESETS, SAMPLE_EPISODE_SCRIPT } from './core/state.js';
import { db } from './core/db.js';
import {
  uid, formatDuration, formatBytes, showToast, escapeHtml,
  readFileAsArrayBuffer, readFileAsDataURL, downloadBlob
} from './core/utils.js';
import { Viewport3D } from './engine/viewport3d.js';
import { ANIMATION_PRESETS, EXPRESSION_PRESETS } from './engine/animationEngine.js';
import { ENVIRONMENT_PRESETS } from './engine/environmentBuilder.js';
import { CAMERA_SHOT_TYPES, CAMERA_MOVEMENTS } from './engine/cameraRig.js';
import { LIGHTING_MOODS } from './engine/lightingRig.js';
import { analyzeScript } from './ai/scriptAnalyzer.js';
import { planEpisodeFromAnalysis, renderStoryboardCardToCanvas } from './ai/scenePlanner.js';
import { AI_CAPABILITY_REPORT, enhanceScriptWithOptionalAI, startVoiceDictation } from './ai/aiProviders.js';
import { audioStudio, BGM_PRESETS, BUILTIN_SFX } from './audio/audioStudio.js';
import { renderTimeline } from './studio/timeline.js';
import { SegmentedRenderer, RESOLUTION_PRESETS, detectSupportedVideoFormats } from './export/segmentedRenderer.js';
import { assembleAndDownloadEpisode, exportProjectJSON, exportFullBackupJSON, exportViewportGLB } from './export/exportManager.js';

let viewport = null;
let segRenderer = null;
let deferredInstallPrompt = null;
let activeDictation = null;
let lastRenderProgress = null;

// Register Service Worker for offline PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((err) => {
      console.warn('SW registration failed:', err);
    });
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  document.getElementById('btn-install-pwa')?.classList.remove('hidden');
});

async function bootstrap() {
  await store.init();

  const canvas = document.getElementById('viewport-canvas');
  viewport = new Viewport3D(canvas);
  viewport.setQuality(store.state.quality);
  segRenderer = new SegmentedRenderer(viewport);

  wireShellControls();
  wireStoreEvents();

  // Auto-generate initial shots from sample script if project has none
  const proj = store.state.project;
  if (proj && (!proj.shots || proj.shots.length === 0) && proj.originalScript) {
    generateEpisodeFromScript(proj.originalScript, { silent: true });
  } else {
    await syncViewportToActiveShot();
  }

  renderCurrentView();
  refreshTimeline();

  viewport.startLoop((dt) => {
    const p = store.state.project;
    if (!p) return;

    if (p.timeline.playing) {
      const total = Math.max(1, p.shots.reduce((a, s) => a + (s.duration || 3.5), 0));
      p.timeline.currentTime += dt;
      if (p.timeline.currentTime >= total) {
        p.timeline.currentTime = 0;
        p.timeline.playing = false;
        audioStudio.stopBGM();
        refreshTimeline();
      }
      const located = findShotAtTime(p, p.timeline.currentTime);
      if (located && located.shot.id !== p.selectedShotId) {
        p.selectedShotId = located.shot.id;
        syncViewportToActiveShot();
        refreshTimeline();
      }
      const localT = located ? p.timeline.currentTime - located.start : 0;
      viewport.renderAtTime(localT, dt);
      updateHUD(located?.shot);
    } else {
      const activeShot = store.getActiveShot();
      const localT = p.timeline.currentTime;
      viewport.renderAtTime(localT, dt);
      updateHUD(activeShot);
    }
  });
}

function findShotAtTime(project, globalTime) {
  let cursor = 0;
  for (const shot of project.shots || []) {
    const dur = shot.duration || 3.5;
    if (globalTime >= cursor && globalTime < cursor + dur) {
      return { shot, start: cursor, end: cursor + dur };
    }
    cursor += dur;
  }
  return project.shots?.length ? { shot: project.shots[0], start: 0, end: project.shots[0].duration || 3.5 } : null;
}

function updateHUD(shot) {
  const badge = document.getElementById('hud-shot-badge');
  const sub = document.getElementById('hud-subtitle');
  if (badge) {
    badge.textContent = shot ? `Shot ${shot.shotNumber} • ${shot.cameraAngle} • ${shot.duration}s` : 'No Shot Selected';
  }
  if (sub) {
    if (shot?.dialogue?.text) {
      sub.textContent = `${shot.dialogue.characterName}: "${shot.dialogue.text}"`;
      sub.classList.remove('hidden');
    } else {
      sub.classList.add('hidden');
    }
  }
}

async function syncViewportToActiveShot() {
  const p = store.state.project;
  if (!p || !viewport) return;
  const shot = store.getActiveShot();
  if (shot) {
    await viewport.loadShot(shot, p, store.state.characters);
  } else {
    viewport.applyEnvironment(p.environment);
    viewport.applyLighting(p.lighting);
    const firstChar = store.state.characters[0];
    if (firstChar) {
      await viewport.syncCharacters([{ characterId: firstChar.id, position: { x: 0, y: 0, z: 0 }, animation: 'idle' }], store.state.characters);
    }
  }
  updateHUD(shot);
}

function generateEpisodeFromScript(scriptText, { silent = false } = {}) {
  const p = store.state.project;
  if (!p) return;
  p.originalScript = scriptText; // Never discard original script
  const analysis = analyzeScript(scriptText);
  const plan = planEpisodeFromAnalysis(analysis, store.state.characters);

  p.scenes = analysis.scenes;
  p.shots = plan.shots;
  p.selectedShotId = plan.shots[0]?.id || null;
  p.timeline.duration = plan.totalDuration;
  p.timeline.currentTime = 0;
  p.scriptMeta = {
    title: analysis.title,
    analyzedAt: analysis.analyzedAt,
    provenance: analysis.provenance
  };
  p.renderState = {
    status: 'ready',
    completedShotIds: [],
    failedShotIds: [],
    totalShots: plan.shots.length
  };

  store.markDirty('generate-episode');
  syncViewportToActiveShot().then(() => {
    try {
      p.thumbnail = viewport.captureThumbnailDataURL();
    } catch (_) {}
  });
  refreshTimeline();
  if (!silent) {
    showToast(`Generated ${analysis.scenes.length} scenes & ${plan.shots.length} shots (${formatDuration(plan.totalDuration)})`, 'success');
  }
}

function wireShellControls() {
  const drawer = document.getElementById('nav-drawer');
  const backdrop = document.getElementById('nav-backdrop');
  const openNav = () => { drawer.classList.add('open'); backdrop.classList.remove('hidden'); };
  const closeNav = () => { drawer.classList.remove('open'); backdrop.classList.add('hidden'); };

  document.getElementById('btn-nav-toggle')?.addEventListener('click', openNav);
  document.getElementById('btn-nav-close')?.addEventListener('click', closeNav);
  backdrop?.addEventListener('click', closeNav);

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setView(btn.dataset.view);
      closeNav();
    });
  });

  document.getElementById('btn-landscape-toggle')?.addEventListener('click', () => {
    const shell = document.getElementById('app-shell');
    shell.classList.toggle('landscape');
    setTimeout(() => viewport?.resize(), 120);
  });

  document.getElementById('btn-collapse-viewport')?.addEventListener('click', (e) => {
    const vp = document.getElementById('viewport-pane');
    vp.classList.toggle('collapsed');
    e.currentTarget.textContent = vp.classList.contains('collapsed') ? '▴' : '▾';
    setTimeout(() => viewport?.resize(), 120);
  });

  document.getElementById('btn-cam-mode')?.addEventListener('click', (e) => {
    if (!viewport) return;
    viewport.manualCameraOverride = !viewport.manualCameraOverride;
    e.currentTarget.textContent = viewport.manualCameraOverride ? '🖐 Orbit Free' : '🎥 Shot Cam';
  });

  document.getElementById('btn-install-pwa')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('btn-install-pwa')?.classList.add('hidden');
  });

  window.addEventListener('resize', () => viewport?.resize());
}

function wireStoreEvents() {
  store.on('view-change', (viewId) => {
    document.querySelectorAll('.nav-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.view === viewId);
    });
    renderCurrentView();
  });

  store.on('autosave-status', (txt) => {
    const el = document.getElementById('badge-autosave');
    if (el) el.textContent = txt;
  });

  store.on('network-change', (isOffline) => {
    const el = document.getElementById('badge-network');
    if (el) {
      el.textContent = isOffline ? 'Offline' : 'Online';
      el.className = `pill ${isOffline ? 'pill-warn' : 'pill-ok'}`;
    }
  });

  store.on('project-loaded', async () => {
    updateHeader();
    await syncViewportToActiveShot();
    refreshTimeline();
    renderCurrentView();
  });

  store.on('project-updated', () => {
    updateHeader();
  });

  store.on('characters-updated', () => {
    syncViewportToActiveShot();
    if (store.state.activeView === 'character-studio') renderCurrentView();
  });

  store.on('quality-change', (q) => {
    viewport?.setQuality(q);
  });

  updateHeader();
}

function updateHeader() {
  const el = document.getElementById('header-project-name');
  if (el && store.state.project) {
    el.textContent = store.state.project.name;
  }
}

function refreshTimeline() {
  const container = document.getElementById('timeline-pane');
  const p = store.state.project;
  if (!container || !p) return;

  renderTimeline(container, p, {
    onTogglePlay() {
      p.timeline.playing = !p.timeline.playing;
      if (p.timeline.playing) {
        audioStudio.ensureContext();
        audioStudio.setVolumes({
          master: p.audio.masterVolume,
          bgm: p.audio.bgmVolume,
          dialogue: p.audio.dialogueVolume,
          sfx: p.audio.sfxVolume
        });
        audioStudio.startBGM(p.audio.bgmPreset);
      } else {
        audioStudio.stopBGM();
      }
      refreshTimeline();
    },
    onStepFrame(dir) {
      p.timeline.playing = false;
      audioStudio.stopBGM();
      const total = Math.max(1, p.shots.reduce((a, s) => a + (s.duration || 3.5), 0));
      p.timeline.currentTime = Math.max(0, Math.min(total, p.timeline.currentTime + dir * (1 / 24)));
      refreshTimeline();
    },
    onZoom(delta) {
      p.timeline.zoom = Math.max(0.5, Math.min(3.0, Number(((p.timeline.zoom || 1) + delta).toFixed(2))));
      refreshTimeline();
    },
    onSeek(time) {
      p.timeline.currentTime = time;
      const found = findShotAtTime(p, time);
      if (found) {
        p.selectedShotId = found.shot.id;
        syncViewportToActiveShot();
      }
      refreshTimeline();
    },
    onSelectShot(shotId) {
      p.selectedShotId = shotId;
      syncViewportToActiveShot();
      refreshTimeline();
      if (['camera-studio', 'animation-editor', 'scene-studio'].includes(store.state.activeView)) {
        renderCurrentView();
      }
    },
    onAddShot() {
      const charId = store.state.characters[0]?.id || 'char_kip';
      const newShot = {
        id: uid('shot'),
        shotNumber: p.shots.length + 1,
        sceneId: p.scenes[0]?.id || uid('scn'),
        sceneNumber: p.scenes[0]?.sceneNumber || 1,
        title: `Custom Shot ${p.shots.length + 1}`,
        duration: 4.0,
        environment: p.environment.preset,
        timeOfDay: p.environment.timeOfDay,
        cameraAngle: 'medium',
        cameraMovement: 'static',
        cameraTargetPos: { x: 0, y: 1.25, z: 0 },
        characterPlacements: [{ characterId: charId, position: { x: 0, y: 0, z: 0 }, rotationY: 0, animation: 'idle', expression: 'neutral' }],
        dialogue: null,
        soundEffects: [],
        provenance: 'manual'
      };
      p.shots.push(newShot);
      p.selectedShotId = newShot.id;
      store.markDirty('add-shot');
      syncViewportToActiveShot();
      refreshTimeline();
    },
    onDuplicateShot() {
      const active = store.getActiveShot();
      if (!active) return;
      const copy = JSON.parse(JSON.stringify(active));
      copy.id = uid('shot');
      copy.shotNumber = p.shots.length + 1;
      copy.title = `${active.title} (Copy)`;
      p.shots.push(copy);
      p.selectedShotId = copy.id;
      store.markDirty('dup-shot');
      syncViewportToActiveShot();
      refreshTimeline();
    },
    onDeleteShot() {
      if (!p.shots.length) return;
      p.shots = p.shots.filter((s) => s.id !== p.selectedShotId);
      p.shots.forEach((s, i) => { s.shotNumber = i + 1; });
      p.selectedShotId = p.shots[0]?.id || null;
      store.markDirty('del-shot');
      syncViewportToActiveShot();
      refreshTimeline();
    }
  });
}

function renderCurrentView() {
  const pane = document.getElementById('studio-pane');
  if (!pane) return;
  const view = store.state.activeView;
  const p = store.state.project;

  switch (view) {
    case 'dashboard': return renderDashboard(pane, p);
    case 'new-animation': return renderNewAnimation(pane);
    case 'script-studio': return renderScriptStudio(pane, p);
    case 'character-studio': return renderCharacterStudio(pane, p);
    case 'scene-studio': return renderSceneStudio(pane, p);
    case 'animation-editor': return renderAnimationEditor(pane, p);
    case 'camera-studio': return renderCameraStudio(pane, p);
    case 'lighting-studio': return renderLightingStudio(pane, p);
    case 'audio-studio': return renderAudioStudioView(pane, p);
    case 'export-studio': return renderExportStudio(pane, p);
    case 'project-library': return renderProjectLibrary(pane);
    case 'settings': return renderSettings(pane);
    default: return renderDashboard(pane, p);
  }
}

/* 1. DASHBOARD */
function renderDashboard(pane, p) {
  const totalDur = (p?.shots || []).reduce((a, s) => a + (s.duration || 3.5), 0);
  pane.innerHTML = `
    <h2 class="studio-title">Dashboard <span class="pill pill-ok">100% Offline Ready</span></h2>
    <p class="studio-desc">Mobile-first 3D animation studio. Paste a full episode script, lock your 3D cast, and produce a segmented animated episode.</p>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">Active Episode</div>
        <div><strong>${escapeHtml(p?.name || 'None')}</strong></div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">
          ${p?.scenes?.length || 0} Scenes • ${p?.shots?.length || 0} Shots • ${formatDuration(totalDur)}
        </div>
      </div>
      <div class="card">
        <div class="card-title">Reusable Cast</div>
        <div><strong>${store.state.characters.length} Characters</strong></div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Identity-locked across episodes</div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Quick Production Workflow</div>
      <div class="grid-2">
        <button class="btn-sm btn-accent" id="dash-go-script">3. AI Script Studio</button>
        <button class="btn-sm btn-primary" id="dash-go-chars">4. Character Studio</button>
        <button class="btn-sm" id="dash-go-scene">5. 3D Scene Studio</button>
        <button class="btn-sm" id="dash-go-export">10. Export Studio</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Honest Mobile AI & Rendering Status</div>
      ${AI_CAPABILITY_REPORT.map((item) => `
        <div class="list-item" style="flex-direction:column;align-items:flex-start;">
          <div style="font-weight:700;font-size:12px;">${escapeHtml(item.feature)} — <span style="color:var(--accent-cyan)">${escapeHtml(item.status)}</span></div>
          <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(item.honestNote)}</div>
        </div>
      `).join('')}
    </div>
  `;

  pane.querySelector('#dash-go-script')?.addEventListener('click', () => store.setView('script-studio'));
  pane.querySelector('#dash-go-chars')?.addEventListener('click', () => store.setView('character-studio'));
  pane.querySelector('#dash-go-scene')?.addEventListener('click', () => store.setView('scene-studio'));
  pane.querySelector('#dash-go-export')?.addEventListener('click', () => store.setView('export-studio'));
}

/* 2. NEW ANIMATION */
function renderNewAnimation(pane) {
  pane.innerHTML = `
    <h2 class="studio-title">New Animation Project</h2>
    <p class="studio-desc">Create a new episode project in your local IndexedDB library.</p>
    <div class="card">
      <label class="field">Episode Title
        <input type="text" id="new-proj-name" value="Episode 102 — Midnight Signal" />
      </label>
      <label class="field">Episode Folder / Series
        <input type="text" id="new-proj-folder" value="Season 1" />
      </label>
      <label class="field">Initial Script (Optional — can paste full 20–30 min script)
        <textarea class="script-box" id="new-proj-script">${escapeHtml(SAMPLE_EPISODE_SCRIPT)}</textarea>
      </label>
      <button class="btn-block btn-accent" id="btn-create-project">CREATE & GENERATE EPISODE</button>
    </div>
  `;

  pane.querySelector('#btn-create-project')?.addEventListener('click', async () => {
    const name = pane.querySelector('#new-proj-name').value.trim() || 'Untitled Episode';
    const folder = pane.querySelector('#new-proj-folder').value.trim() || 'Season 1';
    const script = pane.querySelector('#new-proj-script').value;
    await store.createProject(name, folder, script);
    generateEpisodeFromScript(script);
    store.setView('script-studio');
  });
}

/* 3. AI SCRIPT STUDIO */
function renderScriptStudio(pane, p) {
  const shots = p?.shots || [];
  pane.innerHTML = `
    <h2 class="studio-title">AI Script Studio <span class="pill pill-muted">${escapeHtml(p?.scriptMeta?.provenance || 'rule-based')}</span></h2>
    <p class="studio-desc">Paste a complete 20–30 minute episode script. Your original script is always preserved.</p>

    <div class="card">
      <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">
        <button class="btn-xs" id="btn-dictate-script">🎙 Voice Dictate</button>
        <button class="btn-xs" id="btn-load-sample">📄 Load Sample Script</button>
        <button class="btn-xs" id="btn-ai-enhance">✨ Optional AI Assist</button>
      </div>
      <textarea class="script-box" id="script-editor-area">${escapeHtml(p?.originalScript || '')}</textarea>
      <div style="margin-top:8px;">
        <button class="btn-block btn-accent" id="btn-generate-episode">🎬 GENERATE EPISODE</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Generated Scenes & Shots (${p?.scenes?.length || 0} Scenes • ${shots.length} Shots)</div>
      <div style="max-height:240px;overflow-y:auto;">
        ${shots.map((s) => `
          <div class="list-item ${s.id === p.selectedShotId ? 'active' : ''}" data-shot-id="${s.id}">
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.title)}</div>
              <div style="font-size:10px;color:var(--text-muted);">${escapeHtml(s.environment)} • ${escapeHtml(s.cameraAngle)} • ${s.duration}s</div>
            </div>
            <button class="btn-xs btn-storyboard" data-shot-id="${s.id}">Board</button>
          </div>
        `).join('') || '<div style="font-size:12px;color:var(--text-muted);">No shots generated yet.</div>'}
      </div>
    </div>
    <canvas id="storyboard-preview-canvas" width="320" height="180" class="hidden" style="width:100%;border-radius:8px;border:1px solid var(--border);"></canvas>
  `;

  pane.querySelector('#script-editor-area')?.addEventListener('input', (e) => {
    p.originalScript = e.target.value;
    store.markDirty('script-edit');
  });

  pane.querySelector('#btn-load-sample')?.addEventListener('click', () => {
    pane.querySelector('#script-editor-area').value = SAMPLE_EPISODE_SCRIPT;
    p.originalScript = SAMPLE_EPISODE_SCRIPT;
    store.markDirty('sample-script');
  });

  pane.querySelector('#btn-generate-episode')?.addEventListener('click', () => {
    const txt = pane.querySelector('#script-editor-area').value;
    generateEpisodeFromScript(txt);
    renderCurrentView();
  });

  pane.querySelector('#btn-ai-enhance')?.addEventListener('click', async () => {
    const res = await enhanceScriptWithOptionalAI(p.originalScript, store.state.aiConfig);
    showToast(res.enhanced ? 'AI notes received' : res.reason, res.enhanced ? 'success' : 'info', 4000);
  });

  pane.querySelector('#btn-dictate-script')?.addEventListener('click', (e) => {
    if (activeDictation) {
      activeDictation.stop();
      activeDictation = null;
      e.currentTarget.textContent = '🎙 Voice Dictate';
      return;
    }
    activeDictation = startVoiceDictation({
      onResult: (text) => {
        const box = pane.querySelector('#script-editor-area');
        box.value = `${box.value}\n${text}`.trim();
        p.originalScript = box.value;
        store.markDirty('dictation');
      },
      onError: (err) => showToast(`Voice dictation: ${err}`, 'error'),
      onEnd: () => {
        activeDictation = null;
        const btn = pane.querySelector('#btn-dictate-script');
        if (btn) btn.textContent = '🎙 Voice Dictate';
      }
    });
    if (activeDictation) e.currentTarget.textContent = '⏹ Stop Dictation';
  });

  pane.querySelectorAll('.list-item[data-shot-id]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-storyboard')) return;
      p.selectedShotId = el.dataset.shotId;
      syncViewportToActiveShot();
      refreshTimeline();
      renderCurrentView();
    });
  });

  pane.querySelectorAll('.btn-storyboard').forEach((btn) => {
    btn.addEventListener('click', () => {
      const shot = p.shots.find((s) => s.id === btn.dataset.shotId);
      const sbCanvas = pane.querySelector('#storyboard-preview-canvas');
      if (shot && sbCanvas) {
        sbCanvas.classList.remove('hidden');
        renderStoryboardCardToCanvas(sbCanvas, shot, store.state.characters);
      }
    });
  });
}

/* 4. CHARACTER STUDIO */
function renderCharacterStudio(pane, p) {
  const chars = store.state.characters;
  const selectedId = p.selectedCharacterId || chars[0]?.id;
  const c = chars.find((x) => x.id === selectedId) || chars[0];

  pane.innerHTML = `
    <h2 class="studio-title">Character Studio <button class="btn-xs btn-primary" id="btn-new-char">+ New Character</button></h2>
    <p class="studio-desc">Reusable identity-locked 3D characters. Import GLB/glTF models or customize procedural 3D rigs.</p>

    <div class="card">
      <div class="card-title">Saved Cast Library (${chars.length})</div>
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;">
        ${chars.map((ch) => `
          <button class="btn-xs ${ch.id === c?.id ? 'btn-primary' : ''}" data-select-char="${ch.id}">
            ${ch.identityLocked ? '🔒' : ''} ${escapeHtml(ch.name)}
          </button>
        `).join('')}
      </div>
    </div>

    ${c ? `
      <div class="card">
        <div class="card-title">Character Profile & Identity Lock</div>
        <div class="grid-2">
          <label class="field">Name
            <input type="text" id="char-name" value="${escapeHtml(c.name)}" />
          </label>
          <label class="field">Role
            <input type="text" id="char-role" value="${escapeHtml(c.role || '')}" />
          </label>
        </div>
        <label class="field">Description
          <input type="text" id="char-desc" value="${escapeHtml(c.description || '')}" />
        </label>
        <div class="grid-3">
          <label class="field">Height (m)
            <input type="number" step="0.05" min="0.8" max="2.5" id="char-height" value="${c.height || 1.6}" />
          </label>
          <label class="field">Hair Style
            <select id="char-hair">
              ${['messy', 'bob', 'curly', 'short'].map((h) => `<option value="${h}" ${c.hairStyle === h ? 'selected' : ''}>${h}</option>`).join('')}
            </select>
          </label>
          <label class="field">Expression
            <select id="char-expr">
              ${EXPRESSION_PRESETS.map((ex) => `<option value="${ex}" ${c.defaultExpression === ex ? 'selected' : ''}>${ex}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="grid-3">
          <label class="field">Skin <input type="color" id="col-skin" value="${c.palette?.skin || '#f0c4a0'}" /></label>
          <label class="field">Jacket <input type="color" id="col-jacket" value="${c.palette?.jacket || '#c2410c'}" /></label>
          <label class="field">Pants <input type="color" id="col-pants" value="${c.palette?.pants || '#1e3a5f'}" /></label>
        </div>
        <div style="display:flex;gap:8px;align-items:center;margin-top:6px;">
          <label style="font-size:12px;display:flex;align-items:center;gap:5px;">
            <input type="checkbox" id="char-lock" ${c.identityLocked ? 'checked' : ''} /> Identity Locked
          </label>
          <button class="btn-sm btn-accent" id="btn-save-char" style="margin-left:auto;">Save Profile</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">3D Model (GLB / glTF) & Reference Sheets</div>
        <label class="field">Import Custom .GLB / .GLTF Model
          <input type="file" id="char-glb-input" accept=".glb,.gltf" />
        </label>
        <div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">
          Current Rig: <strong>${c.modelType === 'glb' ? 'Custom GLB Model' : 'Built-in Articulated 3D Rig'}</strong>
        </div>
        <div class="grid-3">
          <label class="field">Front Ref <input type="file" class="char-ref-input" data-ref="front" accept="image/*" /></label>
          <label class="field">Side Ref <input type="file" class="char-ref-input" data-ref="side" accept="image/*" /></label>
          <label class="field">Back Ref <input type="file" class="char-ref-input" data-ref="back" accept="image/*" /></label>
        </div>
      </div>
    ` : ''}
  `;

  pane.querySelectorAll('[data-select-char]').forEach((btn) => {
    btn.addEventListener('click', () => {
      p.selectedCharacterId = btn.dataset.selectChar;
      renderCurrentView();
      viewport?.syncCharacters([{ characterId: p.selectedCharacterId, position: { x: 0, y: 0, z: 0 }, animation: 'idle' }], store.state.characters);
    });
  });

  pane.querySelector('#btn-new-char')?.addEventListener('click', async () => {
    const newChar = {
      id: uid('char'),
      name: `Hero ${chars.length + 1}`,
      role: 'Original Cast',
      description: 'Original animated character',
      identityLocked: true,
      modelType: 'procedural',
      glbAssetId: null,
      height: 1.65,
      proportions: { shoulderWidth: 1, torsoLength: 1, headScale: 1, limbThickness: 1 },
      palette: { skin: '#e7b996', hair: '#1e293b', jacket: '#2563eb', shirt: '#f8fafc', pants: '#0f172a', shoes: '#111827', accent: '#38bdf8' },
      hairStyle: 'messy',
      defaultExpression: 'neutral',
      defaultAnimation: 'idle',
      references: {},
      savedPoses: [],
      createdAt: Date.now()
    };
    await store.saveCharacter(newChar);
    p.selectedCharacterId = newChar.id;
    renderCurrentView();
  });

  pane.querySelector('#btn-save-char')?.addEventListener('click', async () => {
    if (!c) return;
    c.name = pane.querySelector('#char-name').value.trim() || c.name;
    c.role = pane.querySelector('#char-role').value.trim();
    c.description = pane.querySelector('#char-desc').value.trim();
    c.height = Number(pane.querySelector('#char-height').value) || 1.65;
    c.hairStyle = pane.querySelector('#char-hair').value;
    c.defaultExpression = pane.querySelector('#char-expr').value;
    c.identityLocked = pane.querySelector('#char-lock').checked;
    c.palette = {
      ...c.palette,
      skin: pane.querySelector('#col-skin').value,
      jacket: pane.querySelector('#col-jacket').value,
      pants: pane.querySelector('#col-pants').value
    };
    await store.saveCharacter(c);
    showToast(`Saved ${c.name}`, 'success');
  });

  pane.querySelector('#char-glb-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !c) return;
    const buffer = await readFileAsArrayBuffer(file);
    const assetId = uid('glb');
    await db.saveAsset({ id: assetId, name: file.name, type: 'glb', buffer, createdAt: Date.now() });
    c.modelType = 'glb';
    c.glbAssetId = assetId;
    await store.saveCharacter(c);
    showToast(`Imported GLB model: ${file.name}`, 'success');
  });

  pane.querySelectorAll('.char-ref-input').forEach((inp) => {
    inp.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !c) return;
      c.references = c.references || {};
      c.references[inp.dataset.ref] = await readFileAsDataURL(file);
      await store.saveCharacter(c);
      showToast(`Saved ${inp.dataset.ref} reference`, 'success');
    });
  });
}

/* 5. 3D SCENE STUDIO */
function renderSceneStudio(pane, p) {
  const env = p.environment;
  pane.innerHTML = `
    <h2 class="studio-title">3D Scene Studio</h2>
    <p class="studio-desc">Configure 3D sets, weather, fog, sky, and time of day.</p>
    <div class="card">
      <label class="field">Environment Set
        <select id="env-preset">
          ${ENVIRONMENT_PRESETS.map((e) => `<option value="${e.id}" ${env.preset === e.id ? 'selected' : ''}>${e.name}</option>`).join('')}
        </select>
      </label>
      <div class="grid-2">
        <label class="field">Time of Day
          <select id="env-time">
            ${['night', 'dusk', 'dawn', 'day'].map((t) => `<option value="${t}" ${env.timeOfDay === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </label>
        <label class="field">Weather
          <select id="env-weather">
            ${['clear', 'fog', 'rain', 'storm'].map((w) => `<option value="${w}" ${env.weather === w ? 'selected' : ''}>${w}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="grid-2">
        <label class="field">Fog Density (${env.fogDensity})
          <input type="range" min="0" max="0.08" step="0.002" id="env-fog" value="${env.fogDensity}" />
        </label>
        <label class="field">Rain Intensity (${env.rainIntensity})
          <input type="range" min="0" max="1" step="0.05" id="env-rain" value="${env.rainIntensity}" />
        </label>
      </div>
      <button class="btn-block btn-primary" id="btn-apply-env">Apply Environment to Shot & Scene</button>
    </div>
  `;

  pane.querySelector('#btn-apply-env')?.addEventListener('click', () => {
    env.preset = pane.querySelector('#env-preset').value;
    env.timeOfDay = pane.querySelector('#env-time').value;
    env.weather = pane.querySelector('#env-weather').value;
    env.fogDensity = Number(pane.querySelector('#env-fog').value);
    env.rainIntensity = Number(pane.querySelector('#env-rain').value);
    const active = store.getActiveShot();
    if (active) {
      active.environment = env.preset;
      active.timeOfDay = env.timeOfDay;
    }
    store.markDirty('env-update');
    syncViewportToActiveShot();
    refreshTimeline();
    showToast('Environment updated', 'success');
  });
}

/* 6. ANIMATION EDITOR */
function renderAnimationEditor(pane, p) {
  const shot = store.getActiveShot();
  if (!shot) {
    pane.innerHTML = `<h2 class="studio-title">Animation Editor</h2><div class="card">Select or generate a shot first.</div>`;
    return;
  }
  const placements = shot.characterPlacements || [];
  pane.innerHTML = `
    <h2 class="studio-title">Animation Editor</h2>
    <p class="studio-desc">Editing Shot ${shot.shotNumber}: ${escapeHtml(shot.title)}</p>
    <div class="card">
      <div class="grid-2">
        <label class="field">Shot Duration (sec)
          <input type="number" step="0.5" min="1" max="30" id="anim-shot-dur" value="${shot.duration}" />
        </label>
        <label class="field">Playback Speed
          <input type="number" step="0.1" min="0.2" max="2.5" id="anim-speed" value="${viewport?.animEngine.speed || 1}" />
        </label>
      </div>
    </div>
    ${placements.map((pl, idx) => {
      const prof = store.state.characters.find((c) => c.id === pl.characterId);
      return `
        <div class="card">
          <div class="card-title">${escapeHtml(prof?.name || 'Character')}</div>
          <div class="grid-2">
            <label class="field">Animation Clip
              <select class="pl-anim" data-idx="${idx}">
                ${ANIMATION_PRESETS.map((a) => `<option value="${a}" ${pl.animation === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </label>
            <label class="field">Facial Expression
              <select class="pl-expr" data-idx="${idx}">
                ${EXPRESSION_PRESETS.map((ex) => `<option value="${ex}" ${pl.expression === ex ? 'selected' : ''}>${ex}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="grid-3">
            <label class="field">Pos X <input type="number" step="0.2" class="pl-x" data-idx="${idx}" value="${pl.position?.x || 0}" /></label>
            <label class="field">Pos Z <input type="number" step="0.2" class="pl-z" data-idx="${idx}" value="${pl.position?.z || 0}" /></label>
            <label class="field">Rot Y <input type="number" step="0.2" class="pl-rot" data-idx="${idx}" value="${pl.rotationY || 0}" /></label>
          </div>
        </div>
      `;
    }).join('')}
  `;

  pane.querySelector('#anim-shot-dur')?.addEventListener('change', (e) => {
    shot.duration = Math.max(1, Number(e.target.value) || 3.5);
    store.markDirty('shot-duration');
    refreshTimeline();
  });
  pane.querySelector('#anim-speed')?.addEventListener('change', (e) => {
    viewport?.animEngine.setSpeed(Number(e.target.value));
  });

  pane.querySelectorAll('.pl-anim').forEach((el) => el.addEventListener('change', () => {
    placements[el.dataset.idx].animation = el.value;
    store.markDirty('char-anim');
    refreshTimeline();
  }));
  pane.querySelectorAll('.pl-expr').forEach((el) => el.addEventListener('change', () => {
    placements[el.dataset.idx].expression = el.value;
    store.markDirty('char-expr');
  }));
  pane.querySelectorAll('.pl-x, .pl-z, .pl-rot').forEach((el) => el.addEventListener('change', () => {
    const idx = Number(el.dataset.idx);
    if (el.classList.contains('pl-x')) placements[idx].position.x = Number(el.value);
    if (el.classList.contains('pl-z')) placements[idx].position.z = Number(el.value);
    if (el.classList.contains('pl-rot')) placements[idx].rotationY = Number(el.value);
    store.markDirty('char-pos');
    syncViewportToActiveShot();
  }));
}

/* 7. CAMERA STUDIO */
function renderCameraStudio(pane) {
  const shot = store.getActiveShot();
  if (!shot) {
    pane.innerHTML = `<h2 class="studio-title">Camera Studio</h2><div class="card">No active shot.</div>`;
    return;
  }
  pane.innerHTML = `
    <h2 class="studio-title">Camera Studio</h2>
    <p class="studio-desc">Cinematic framing, camera movements, FOV, and handheld shake for Shot ${shot.shotNumber}.</p>
    <div class="card">
      <div class="grid-2">
        <label class="field">Shot Framing
          <select id="cam-angle">
            ${CAMERA_SHOT_TYPES.map((t) => `<option value="${t}" ${shot.cameraAngle === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </label>
        <label class="field">Camera Movement
          <select id="cam-move">
            ${CAMERA_MOVEMENTS.map((m) => `<option value="${m}" ${shot.cameraMovement === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="grid-2">
        <label class="field">Field of View (FOV)
          <input type="number" min="20" max="85" id="cam-fov" value="${shot.fov || 44}" />
        </label>
        <label class="field">Camera Shake (0–1)
          <input type="number" min="0" max="1" step="0.1" id="cam-shake" value="${shot.cameraShake || 0}" />
        </label>
      </div>
    </div>
  `;

  pane.querySelector('#cam-angle')?.addEventListener('change', (e) => {
    shot.cameraAngle = e.target.value;
    store.markDirty('cam-angle');
    refreshTimeline();
  });
  pane.querySelector('#cam-move')?.addEventListener('change', (e) => {
    shot.cameraMovement = e.target.value;
    store.markDirty('cam-move');
    refreshTimeline();
  });
  pane.querySelector('#cam-fov')?.addEventListener('change', (e) => {
    shot.fov = Number(e.target.value);
    store.markDirty('cam-fov');
  });
  pane.querySelector('#cam-shake')?.addEventListener('change', (e) => {
    shot.cameraShake = Number(e.target.value);
    store.markDirty('cam-shake');
  });
}

/* 8. LIGHTING STUDIO */
function renderLightingStudio(pane, p) {
  const l = p.lighting;
  pane.innerHTML = `
    <h2 class="studio-title">Lighting Studio</h2>
    <p class="studio-desc">Cinematic 3-point lighting, rim glow, exposure, and 1980s atmosphere presets.</p>
    <div class="card">
      <div class="card-title">Mood Presets</div>
      <div class="grid-2">
        ${Object.entries(LIGHTING_MOODS).map(([k, m]) => `
          <button class="btn-xs light-mood-btn" data-mood="${k}">${m.name}</button>
        `).join('')}
      </div>
    </div>
    <div class="card">
      <div class="grid-2">
        <label class="field">Key Light Color <input type="color" id="l-key-col" value="${l.keyColor}" /></label>
        <label class="field">Rim Light Color <input type="color" id="l-rim-col" value="${l.rimColor}" /></label>
      </div>
      <div class="grid-2">
        <label class="field">Key Intensity <input type="range" min="0" max="3" step="0.1" id="l-key-int" value="${l.keyIntensity}" /></label>
        <label class="field">Rim Intensity <input type="range" min="0" max="3" step="0.1" id="l-rim-int" value="${l.rimIntensity}" /></label>
      </div>
      <label class="field">Cinematic Exposure (${l.exposure})
        <input type="range" min="0.5" max="2.0" step="0.05" id="l-exp" value="${l.exposure}" />
      </label>
    </div>
  `;

  pane.querySelectorAll('.light-mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = LIGHTING_MOODS[btn.dataset.mood];
      Object.assign(p.lighting, m);
      const shot = store.getActiveShot();
      if (shot) shot.lightingOverride = { ...m };
      store.markDirty('lighting-mood');
      viewport?.applyLighting(p.lighting);
      renderCurrentView();
    });
  });

  const applyCustom = () => {
    l.keyColor = pane.querySelector('#l-key-col').value;
    l.rimColor = pane.querySelector('#l-rim-col').value;
    l.keyIntensity = Number(pane.querySelector('#l-key-int').value);
    l.rimIntensity = Number(pane.querySelector('#l-rim-int').value);
    l.exposure = Number(pane.querySelector('#l-exp').value);
    viewport?.applyLighting(l);
    store.markDirty('lighting-custom');
  };
  pane.querySelectorAll('#l-key-col, #l-rim-col, #l-key-int, #l-rim-int, #l-exp').forEach((el) => {
    el.addEventListener('input', applyCustom);
  });
}

/* 9. AUDIO STUDIO */
async function renderAudioStudioView(pane, p) {
  const clips = await db.listAudioClips();
  pane.innerHTML = `
    <h2 class="studio-title">Audio Studio</h2>
    <p class="studio-desc">Synthesize retro-synth BGM & SFX offline, record voice lines, or import local audio files.</p>

    <div class="card">
      <div class="card-title">Background Music & Mix</div>
      <label class="field">BGM Preset
        <select id="aud-bgm-preset">
          ${BGM_PRESETS.map((b) => `<option value="${b.id}" ${p.audio.bgmPreset === b.id ? 'selected' : ''}>${b.name}</option>`).join('')}
        </select>
      </label>
      <div class="grid-3">
        <label class="field">Master <input type="range" min="0" max="1" step="0.05" id="aud-master" value="${p.audio.masterVolume}" /></label>
        <label class="field">BGM <input type="range" min="0" max="1" step="0.05" id="aud-bgm" value="${p.audio.bgmVolume}" /></label>
        <label class="field">SFX <input type="range" min="0" max="1" step="0.05" id="aud-sfx" value="${p.audio.sfxVolume}" /></label>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn-sm btn-primary" id="btn-test-bgm">▶ Preview BGM</button>
        <button class="btn-sm" id="btn-stop-bgm">⏹ Stop</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Built-In SFX Synthesizer</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${BUILTIN_SFX.map((s) => `<button class="btn-xs btn-sfx-test" data-sfx="${s}">🔊 ${s}</button>`).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-title">Import Dialogue / Music or Record Voice</div>
      <div class="grid-2" style="margin-bottom:8px;">
        <button class="btn-sm btn-accent" id="btn-rec-voice">🎙 Record Voice</button>
        <label class="btn-sm" style="text-align:center;cursor:pointer;">
          📁 Import Audio
          <input type="file" id="aud-file-input" accept="audio/*" class="hidden" />
        </label>
      </div>
      <div style="max-height:140px;overflow-y:auto;">
        ${clips.map((cl) => `
          <div class="list-item">
            <span style="font-size:12px;">${escapeHtml(cl.name)} (${cl.duration}s)</span>
            <button class="btn-xs btn-play-clip" data-id="${cl.id}">▶</button>
          </div>
        `).join('') || '<div style="font-size:11px;color:var(--text-muted);">No imported/recorded clips yet.</div>'}
      </div>
    </div>
  `;

  pane.querySelector('#aud-bgm-preset')?.addEventListener('change', (e) => {
    p.audio.bgmPreset = e.target.value;
    store.markDirty('bgm-preset');
  });

  pane.querySelector('#btn-test-bgm')?.addEventListener('click', () => {
    audioStudio.ensureContext();
    audioStudio.setVolumes({ master: p.audio.masterVolume, bgm: p.audio.bgmVolume, sfx: p.audio.sfxVolume });
    audioStudio.startBGM(p.audio.bgmPreset);
  });
  pane.querySelector('#btn-stop-bgm')?.addEventListener('click', () => audioStudio.stopBGM());

  pane.querySelectorAll('.btn-sfx-test').forEach((btn) => {
    btn.addEventListener('click', () => audioStudio.playSFX(btn.dataset.sfx));
  });

  pane.querySelector('#aud-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await audioStudio.importAudioFile(file, 'dialogue');
    showToast(`Imported ${file.name}`, 'success');
    renderCurrentView();
  });

  let isRecording = false;
  pane.querySelector('#btn-rec-voice')?.addEventListener('click', async (e) => {
    if (!isRecording) {
      try {
        await audioStudio.startVoiceRecording();
        isRecording = true;
        e.currentTarget.textContent = '⏹ Stop Recording';
      } catch (err) {
        showToast(err.message, 'error');
      }
    } else {
      await audioStudio.stopVoiceRecording('Dialogue Line');
      isRecording = false;
      showToast('Voice recording saved to library', 'success');
      renderCurrentView();
    }
  });

  pane.querySelectorAll('.btn-play-clip').forEach((btn) => {
    btn.addEventListener('click', () => audioStudio.playSavedClip(btn.dataset.id));
  });
}

/* 10. EXPORT STUDIO */
async function renderExportStudio(pane, p) {
  const formats = detectSupportedVideoFormats();
  const renderedShots = await db.getRenderedShotsForProject(p.id);
  const totalShots = p.shots?.length || 0;
  const pct = totalShots > 0 ? Math.round((renderedShots.length / totalShots) * 100) : 0;

  pane.innerHTML = `
    <h2 class="studio-title">Export Studio</h2>
    <p class="studio-desc">Segmented shot-by-shot rendering prevents mobile memory crashes on 20–30 minute episodes.</p>

    <div class="card">
      <div class="card-title">Android Chrome Codec Support (Runtime Check)</div>
      <div style="font-size:12px;margin-bottom:6px;">
        MP4 Direct: <strong style="color:${formats.mp4Supported ? '#34d399' : '#fbbf24'}">${formats.mp4Supported ? 'Supported' : 'Not Supported by this Chrome build (Using WebM)'}</strong><br/>
        WebM (VP8/VP9): <strong style="color:${formats.webmSupported ? '#34d399' : '#fda4af'}">${formats.webmSupported ? 'Supported' : 'Unavailable'}</strong>
      </div>
      ${!formats.mp4Supported ? `<div style="font-size:11px;color:var(--text-muted);">Note: Android Chrome records HTML5 Canvas natively as WebM. WebM plays directly in Android Chrome/VLC, or can be remuxed to MP4 offline via Termux FFmpeg.</div>` : ''}
    </div>

    <div class="card">
      <div class="card-title">Segmented Render Settings</div>
      <div class="grid-3">
        <label class="field">Resolution
          <select id="exp-res">
            ${Object.entries(RESOLUTION_PRESETS).map(([k, r]) => `<option value="${k}" ${k === '720p' ? 'selected' : ''}>${r.label}</option>`).join('')}
          </select>
        </label>
        <label class="field">FPS
          <select id="exp-fps">
            <option value="24" selected>24 fps (Cinema)</option>
            <option value="30">30 fps</option>
          </select>
        </label>
        <label class="field">Format
          <select id="exp-mime">
            ${formats.supported.map((f) => `<option value="${f.mime}">${f.label}</option>`).join('')}
          </select>
        </label>
      </div>
      <div style="margin:8px 0;">
        <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;">
          <span>Rendered Shots: ${renderedShots.length} / ${totalShots}</span>
          <span>${pct}%</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" id="exp-progress-fill" style="width:${pct}%"></div></div>
        <div id="exp-status-text" style="font-size:11px;color:var(--text-muted);margin-top:4px;">
          ${lastRenderProgress ? `Last: Shot ${lastRenderProgress.currentIndex}/${lastRenderProgress.totalShots} (${lastRenderProgress.status})` : 'Ready to render.'}
        </div>
      </div>
      <div class="grid-2">
        <button class="btn-sm btn-accent" id="btn-start-seg-render">▶ Render / Resume Shots</button>
        <button class="btn-sm btn-danger" id="btn-cancel-render">⏹ Cancel</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Assemble & Export Deliverables</div>
      <div class="grid-2">
        <button class="btn-sm btn-primary" id="btn-assemble-video">🎬 Assemble & Save Video</button>
        <button class="btn-sm" id="btn-export-glb">🧊 Export 3D Scene (.GLB)</button>
        <button class="btn-sm" id="btn-export-json">📄 Export Project (.JSON)</button>
        <button class="btn-sm btn-danger" id="btn-clear-cache-shots">🗑 Clear Shot Cache</button>
      </div>
    </div>
  `;

  pane.querySelector('#btn-start-seg-render')?.addEventListener('click', async () => {
    const res = pane.querySelector('#exp-res').value;
    const fps = Number(pane.querySelector('#exp-fps').value);
    const mimeType = pane.querySelector('#exp-mime')?.value;
    try {
      const result = await segRenderer.renderEpisodeSegmented(
        p,
        store.state.characters,
        { resolution: res, fps, mimeType, resume: true },
        (prog) => {
          lastRenderProgress = prog;
          const pPct = Math.round((prog.completedCount / prog.totalShots) * 100);
          const fill = pane.querySelector('#exp-progress-fill');
          const txt = pane.querySelector('#exp-status-text');
          if (fill) fill.style.width = `${pPct}%`;
          if (txt) txt.textContent = `Shot ${prog.currentIndex}/${prog.totalShots}: ${prog.status} • ${formatBytes(prog.totalBytes)}`;
        }
      );
      showToast(result.cancelled ? 'Render paused (progress saved)' : `Completed ${result.completedIds.length}/${result.totalShots} shots!`, 'success');
      renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  pane.querySelector('#btn-cancel-render')?.addEventListener('click', () => segRenderer.cancel());

  pane.querySelector('#btn-assemble-video')?.addEventListener('click', async () => {
    try {
      const info = await assembleAndDownloadEpisode(p);
      showToast(`Saved ${info.shotCount} shots (${formatBytes(info.size)}) as .${info.ext}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  pane.querySelector('#btn-export-glb')?.addEventListener('click', async () => {
    const size = await exportViewportGLB(viewport, p.name);
    showToast(`Exported 3D scene GLB (${formatBytes(size)})`, 'success');
  });

  pane.querySelector('#btn-export-json')?.addEventListener('click', () => {
    exportProjectJSON(p);
    showToast('Project JSON exported', 'success');
  });

  pane.querySelector('#btn-clear-cache-shots')?.addEventListener('click', async () => {
    await db.deleteRenderedShotsForProject(p.id);
    lastRenderProgress = null;
    showToast('Cleared rendered shot cache', 'info');
    renderCurrentView();
  });
}

/* 11. PROJECT LIBRARY */
function renderProjectLibrary(pane) {
  const projects = store.state.projects;
  const activeId = store.state.project?.id;
  pane.innerHTML = `
    <h2 class="studio-title">Project Library <button class="btn-xs btn-primary" id="btn-lib-backup">💾 Backup All</button></h2>
    <p class="studio-desc">Manage local projects stored in IndexedDB.</p>
    <div class="card">
      ${projects.map((proj) => `
        <div class="list-item ${proj.id === activeId ? 'active' : ''}">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(proj.name)}</div>
            <div style="font-size:10px;color:var(--text-muted);">${escapeHtml(proj.episodeFolder || 'Season 1')} • ${proj.shots?.length || 0} shots</div>
          </div>
          <div style="display:flex;gap:4px;">
            <button class="btn-xs btn-open-proj" data-id="${proj.id}">Open</button>
            <button class="btn-xs btn-dup-proj" data-id="${proj.id}">Dup</button>
            <button class="btn-xs btn-danger btn-del-proj" data-id="${proj.id}">Del</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  pane.querySelector('#btn-lib-backup')?.addEventListener('click', () => exportFullBackupJSON());
  pane.querySelectorAll('.btn-open-proj').forEach((b) => b.addEventListener('click', () => store.openProject(b.dataset.id)));
  pane.querySelectorAll('.btn-dup-proj').forEach((b) => b.addEventListener('click', () => store.duplicateProject(b.dataset.id)));
  pane.querySelectorAll('.btn-del-proj').forEach((b) => b.addEventListener('click', () => store.deleteProject(b.dataset.id)));
}

/* 12. SETTINGS */
async function renderSettings(pane) {
  const est = await db.getStorageEstimate();
  const ai = store.state.aiConfig;
  pane.innerHTML = `
    <h2 class="studio-title">Settings & Mobile Optimization</h2>
    <p class="studio-desc">Tune WebGL quality for battery life, thermals, and optional free AI endpoints.</p>

    <div class="card">
      <div class="card-title">Mobile Rendering Quality</div>
      <select id="set-quality">
        ${Object.entries(QUALITY_PRESETS).map(([k, q]) => `<option value="${k}" ${store.state.quality === k ? 'selected' : ''}>${q.label}</option>`).join('')}
      </select>
      <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">
        Local IndexedDB Storage Used: <strong>${formatBytes(est.usage || 0)}</strong>
      </div>
    </div>

    <div class="card">
      <div class="card-title">Optional Free AI Endpoint (Non-Mandatory)</div>
      <label class="field">AI Mode
        <select id="set-ai-mode">
          <option value="rule-based" ${ai.mode === 'rule-based' ? 'selected' : ''}>100% Offline Rule-Based (Default)</option>
          <option value="optional-cloud-llm" ${ai.mode === 'optional-cloud-llm' ? 'selected' : ''}>Optional Free Cloud/Local LLM Endpoint</option>
        </select>
      </label>
      <label class="field">Endpoint URL (e.g. Ollama / Groq / OpenAI-compatible)
        <input type="text" id="set-ai-endpoint" value="${escapeHtml(ai.endpoint || '')}" placeholder="https://..." />
      </label>
      <label class="field">API Key (Optional, stored locally only)
        <input type="password" id="set-ai-key" value="${escapeHtml(ai.apiKey || '')}" />
      </label>
      <button class="btn-sm btn-primary" id="btn-save-settings">Save Settings</button>
    </div>
  `;

  pane.querySelector('#set-quality')?.addEventListener('change', (e) => {
    store.setQuality(e.target.value);
    showToast(`Quality set to ${e.target.value}`, 'success');
  });

  pane.querySelector('#btn-save-settings')?.addEventListener('click', () => {
    store.setAIConfig({
      mode: pane.querySelector('#set-ai-mode').value,
      endpoint: pane.querySelector('#set-ai-endpoint').value,
      apiKey: pane.querySelector('#set-ai-key').value
    });
    showToast('Settings saved', 'success');
  });
}

bootstrap().catch((err) => {
  console.error('ANIMORA STUDIO bootstrap failed:', err);
  showToast(`Startup error: ${err.message}`, 'error', 6000);
});
