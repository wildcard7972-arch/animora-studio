import { db } from './db.js';
import { uid, debounce, deepClone, showToast } from './utils.js';

export const QUALITY_PRESETS = {
  low: {
    label: 'Low (Battery Saver)',
    pixelRatio: 0.75,
    shadowMapSize: 512,
    shadowsEnabled: false,
    particleMultiplier: 0.3,
    fpsCap: 24,
    antialias: false
  },
  medium: {
    label: 'Medium (Mobile Balanced)',
    pixelRatio: 1.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    particleMultiplier: 0.6,
    fpsCap: 30,
    antialias: true
  },
  high: {
    label: 'High (Cinematic Mobile)',
    pixelRatio: 1.5,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    particleMultiplier: 1.0,
    fpsCap: 30,
    antialias: true
  },
  cinematic: {
    label: 'Cinematic (Max Detail)',
    pixelRatio: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1.5) : 1.5,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    particleMultiplier: 1.4,
    fpsCap: 30,
    antialias: true
  }
};

export function createStarterCharacters() {
  const now = Date.now();
  return [
    {
      id: 'char_kip',
      name: 'Kip Mercer',
      role: 'Lead Investigator',
      description: '13-year-old amateur radio tinkerer with a vintage bomber jacket and flashlight.',
      identityLocked: true,
      modelType: 'procedural',
      glbAssetId: null,
      height: 1.55,
      proportions: { shoulderWidth: 0.92, torsoLength: 0.95, headScale: 1.08, limbThickness: 0.92 },
      palette: {
        skin: '#f0c4a0',
        hair: '#3d251e',
        jacket: '#c2410c',
        shirt: '#e2e8f0',
        pants: '#1e3a5f',
        shoes: '#111827',
        accent: '#f59e0b'
      },
      hairStyle: 'messy',
      defaultExpression: 'focused',
      defaultAnimation: 'idle',
      references: { front: null, side: null, back: null, clothing: null, hair: null },
      savedPoses: [
        { name: 'Flashlight Aim', armRightX: -1.1, armLeftX: -0.2, headY: 0.1 },
        { name: 'Walkie-Talkie', armRightX: -1.35, armRightZ: -0.35, headX: 0.1 }
      ],
      createdAt: now
    },
    {
      id: 'char_maya',
      name: 'Maya Vance',
      role: 'Strategist & Cartographer',
      description: 'Sharp-eyed teenager wearing a teal windbreaker and carrying a battered satchel.',
      identityLocked: true,
      modelType: 'procedural',
      glbAssetId: null,
      height: 1.60,
      proportions: { shoulderWidth: 0.88, torsoLength: 0.96, headScale: 1.05, limbThickness: 0.88 },
      palette: {
        skin: '#d99b78',
        hair: '#1c1917',
        jacket: '#0f766e',
        shirt: '#fef3c7',
        pants: '#334155',
        shoes: '#be123c',
        accent: '#38bdf8'
      },
      hairStyle: 'bob',
      defaultExpression: 'neutral',
      defaultAnimation: 'idle',
      references: { front: null, side: null, back: null, clothing: null, hair: null },
      savedPoses: [
        { name: 'Pointing Map', armLeftX: -0.9, armRightX: -0.3, headY: -0.2 }
      ],
      createdAt: now + 1
    },
    {
      id: 'char_eli',
      name: 'Eli Reyes',
      role: 'Tech & Synth Specialist',
      description: 'Observant coder with retro headphones, burgundy hoodie, and quick reflexes.',
      identityLocked: true,
      modelType: 'procedural',
      glbAssetId: null,
      height: 1.58,
      proportions: { shoulderWidth: 0.95, torsoLength: 0.98, headScale: 1.04, limbThickness: 0.95 },
      palette: {
        skin: '#c68b59',
        hair: '#18181b',
        jacket: '#881337',
        shirt: '#94a3b8',
        pants: '#1f2937',
        shoes: '#f8fafc',
        accent: '#fb7185'
      },
      hairStyle: 'curly',
      defaultExpression: 'surprised',
      defaultAnimation: 'idle',
      references: { front: null, side: null, back: null, clothing: null, hair: null },
      savedPoses: [],
      createdAt: now + 2
    },
    {
      id: 'char_harlan',
      name: 'Chief Harlan',
      role: 'Town Sheriff',
      description: 'Grizzled small-town sheriff in a tan utility coat with a steady, protective presence.',
      identityLocked: true,
      modelType: 'procedural',
      glbAssetId: null,
      height: 1.84,
      proportions: { shoulderWidth: 1.15, torsoLength: 1.06, headScale: 0.96, limbThickness: 1.12 },
      palette: {
        skin: '#e7b996',
        hair: '#6b7280',
        jacket: '#785a3c',
        shirt: '#cbd5e1',
        pants: '#292524',
        shoes: '#09090b',
        accent: '#eab308'
      },
      hairStyle: 'short',
      defaultExpression: 'serious',
      defaultAnimation: 'idle',
      references: { front: null, side: null, back: null, clothing: null, hair: null },
      savedPoses: [],
      createdAt: now + 3
    }
  ];
}

export const SAMPLE_EPISODE_SCRIPT = `TITLE: ECHOES ON PINECREST RIDGE
EPISODE: 101 - THE STATIC SIGNAL

SCENE 1 - EXT. PINECREST SUBURBAN STREET - NIGHT
A misty 1985 autumn night. Amber streetlights flicker over wet asphalt. Tall pine trees line the quiet road. KIP (13) and MAYA (13) stand beside their bikes near a glowing streetlight. Thunder rumbles in the distance.

KIP
(focused)
Did you hear that? Channel four just dropped to pure static.

MAYA
(surprised)
Look at the streetlight, Kip. It is pulsing in Morse code.

Kip raises his flashlight and looks around nervously. Rain begins to fall lightly.
SFX: Distant thunder crack and radio static hum.

SCENE 2 - INT. BASEMENT RADIO LAB - NIGHT
Warm tungsten desk lamp illuminates cluttered shelves, oscilloscope screens, and wooden table. ELI (13) sits near the radio console while Kip and Maya hurry in.

ELI
(scared)
Guys, the receiver logged a three-minute transmission from Old Mill Woods.

MAYA
(determined)
Then we ride out before midnight. Grab the battery packs.

KIP
(neutral)
Wait. Look at the signal pattern on the monitor. Something is answering back.

SFX: Synth bass pulse and Geiger counter clicks.

SCENE 3 - EXT. OLD MILL WOODS - NIGHT
Dense fog blankets the forest floor. Moonlight cuts through tall pine silhouettes. CHIEF HARLAN steps out from behind a patrol cruiser, shining a heavy beam into the trees.

HARLAN
(angry)
Kids! Get back to the road right now. This perimeter is closed!

KIP
(scared)
Chief! There is something glowing beyond the creek!

A strange crimson light pulses through the mist. Everyone turns toward the trees.
SFX: Low sub-bass drone and snapping twigs.`;

export function createDefaultProject(name = 'Episode 101 — Echoes on Pinecrest Ridge') {
  return {
    id: uid('proj'),
    name,
    episodeFolder: 'Season 1',
    sceneFolder: 'Episode 101',
    thumbnail: null,
    originalScript: SAMPLE_EPISODE_SCRIPT,
    scriptMeta: {
      title: 'ECHOES ON PINECREST RIDGE',
      analyzedAt: null,
      provenance: 'rule-based'
    },
    scenes: [],
    shots: [],
    selectedShotId: null,
    selectedCharacterId: 'char_kip',
    timeline: {
      currentTime: 0,
      duration: 24,
      zoom: 1,
      playing: false,
      loop: false
    },
    environment: {
      preset: 'suburban-street-night',
      timeOfDay: 'night',
      weather: 'fog',
      fogDensity: 0.032,
      rainIntensity: 0.25,
      smokeIntensity: 0.15,
      skyColor: '#070b17'
    },
    lighting: {
      ambientIntensity: 0.35,
      ambientColor: '#3b4f7a',
      keyIntensity: 1.25,
      keyColor: '#ffd6a5',
      rimIntensity: 1.1,
      rimColor: '#ff3b6b',
      exposure: 1.1,
      contrast: 1.08
    },
    audio: {
      masterVolume: 0.9,
      bgmPreset: 'retro-synth-mystery',
      bgmVolume: 0.45,
      dialogueVolume: 1.0,
      sfxVolume: 0.75,
      tracks: []
    },
    renderState: {
      status: 'idle',
      completedShotIds: [],
      failedShotIds: [],
      totalShots: 0
    },
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
}

class Store {
  constructor() {
    this.state = {
      activeView: 'dashboard',
      project: null,
      projects: [],
      characters: [],
      quality: 'medium',
      landscapeMode: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      aiConfig: {
        mode: 'rule-based',
        endpoint: '',
        apiKey: '',
        model: 'gemini-2.0-flash'
      },
      autosaveStatus: 'Saved',
      lastCrashRecovery: false
    };
    this.listeners = new Map();
    this._debouncedSave = debounce(() => this.persistCurrentProject(), 600);
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, payload) {
    this.listeners.get(event)?.forEach((fn) => {
      try {
        fn(payload, this.state);
      } catch (err) {
        console.error(`[Store] listener error for ${event}:`, err);
      }
    });
  }

  async init() {
    const savedQuality = await db.getMeta('quality');
    if (savedQuality && QUALITY_PRESETS[savedQuality]) {
      this.state.quality = savedQuality;
    }

    const savedAi = await db.getMeta('aiConfig');
    if (savedAi) {
      this.state.aiConfig = { ...this.state.aiConfig, ...savedAi };
    }

    let chars = await db.listCharacters();
    if (chars.length === 0) {
      chars = createStarterCharacters();
      for (const c of chars) {
        await db.saveCharacter(c);
      }
    }
    this.state.characters = chars;

    let projects = await db.listProjects();
    if (projects.length === 0) {
      const def = createDefaultProject();
      await db.saveProject(def);
      projects = [def];
    }
    this.state.projects = projects;

    const lastProjectId = await db.getMeta('lastProjectId');
    const active = projects.find((p) => p.id === lastProjectId) || projects[0];
    this.state.project = deepClone(active);

    window.addEventListener('online', () => {
      this.state.offline = false;
      this.emit('network-change', false);
    });
    window.addEventListener('offline', () => {
      this.state.offline = true;
      this.emit('network-change', true);
    });

    this.emit('ready', this.state);
  }

  setView(viewId) {
    this.state.activeView = viewId;
    this.emit('view-change', viewId);
  }

  setQuality(quality) {
    if (!QUALITY_PRESETS[quality]) return;
    this.state.quality = quality;
    db.setMeta('quality', quality);
    this.emit('quality-change', quality);
  }

  setAIConfig(partial) {
    this.state.aiConfig = { ...this.state.aiConfig, ...partial };
    db.setMeta('aiConfig', this.state.aiConfig);
    this.emit('ai-config-change', this.state.aiConfig);
  }

  markDirty(reason = 'edit') {
    this.state.autosaveStatus = 'Saving...';
    this.emit('autosave-status', this.state.autosaveStatus);
    this._debouncedSave();
    this.emit('project-updated', { reason, project: this.state.project });
  }

  async persistCurrentProject() {
    if (!this.state.project) return;
    try {
      await db.saveProject(deepClone(this.state.project));
      this.state.projects = await db.listProjects();
      this.state.autosaveStatus = `Autosaved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      this.emit('autosave-status', this.state.autosaveStatus);
      this.emit('projects-list-updated', this.state.projects);
    } catch (err) {
      console.error('Autosave failed:', err);
      this.state.autosaveStatus = 'Save error';
      this.emit('autosave-status', this.state.autosaveStatus);
      showToast('Autosave failed: storage may be full', 'error');
    }
  }

  async createProject(name, episodeFolder = 'Season 1', script = SAMPLE_EPISODE_SCRIPT) {
    const proj = createDefaultProject(name || 'Untitled Episode');
    proj.episodeFolder = episodeFolder;
    proj.originalScript = script;
    await db.saveProject(proj);
    this.state.project = deepClone(proj);
    this.state.projects = await db.listProjects();
    this.emit('project-loaded', this.state.project);
    this.emit('projects-list-updated', this.state.projects);
    return proj;
  }

  async openProject(id) {
    const proj = await db.getProject(id);
    if (!proj) return null;
    this.state.project = deepClone(proj);
    await db.setMeta('lastProjectId', proj.id);
    this.emit('project-loaded', this.state.project);
    return proj;
  }

  async renameProject(id, newName) {
    const proj = await db.getProject(id);
    if (!proj) return;
    proj.name = newName.trim() || proj.name;
    await db.saveProject(proj);
    if (this.state.project?.id === id) {
      this.state.project.name = proj.name;
      this.emit('project-updated', { reason: 'rename', project: this.state.project });
    }
    this.state.projects = await db.listProjects();
    this.emit('projects-list-updated', this.state.projects);
  }

  async duplicateProject(id) {
    const proj = await db.getProject(id);
    if (!proj) return null;
    const copy = deepClone(proj);
    copy.id = uid('proj');
    copy.name = `${proj.name} (Copy)`;
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    await db.saveProject(copy);
    this.state.projects = await db.listProjects();
    this.emit('projects-list-updated', this.state.projects);
    return copy;
  }

  async deleteProject(id) {
    await db.deleteProject(id);
    this.state.projects = await db.listProjects();
    if (this.state.projects.length === 0) {
      await this.createProject('Episode 101 — New Project');
    } else if (this.state.project?.id === id) {
      await this.openProject(this.state.projects[0].id);
    }
    this.emit('projects-list-updated', this.state.projects);
  }

  async saveCharacter(char) {
    await db.saveCharacter(char);
    this.state.characters = await db.listCharacters();
    this.emit('characters-updated', this.state.characters);
    return char;
  }

  async deleteCharacter(id) {
    await db.deleteCharacter(id);
    this.state.characters = await db.listCharacters();
    this.emit('characters-updated', this.state.characters);
  }

  getActiveShot() {
    const p = this.state.project;
    if (!p || !p.shots.length) return null;
    return p.shots.find((s) => s.id === p.selectedShotId) || p.shots[0];
  }

  selectShot(shotId) {
    if (!this.state.project) return;
    this.state.project.selectedShotId = shotId;
    this.emit('shot-selected', this.getActiveShot());
  }
}

export const store = new Store();
