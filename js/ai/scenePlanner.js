import { uid } from '../core/utils.js';

const LIGHTING_MOODS = {
  'mystery-85': {
    name: "Mystery '85 (Blue + Crimson Rim)",
    ambientColor: '#3b4f7a',
    ambientIntensity: 0.38,
    keyColor: '#ffd6a5',
    keyIntensity: 1.25,
    rimColor: '#ff3b6b',
    rimIntensity: 1.25
  },
  'warm-nostalgia': {
    name: 'Warm Tungsten Nostalgia',
    ambientColor: '#6b4c35',
    ambientIntensity: 0.5,
    keyColor: '#ffbe76',
    keyIntensity: 1.4,
    rimColor: '#f97316',
    rimIntensity: 0.85
  },
  'crimson-alert': {
    name: 'Crimson Anomaly Alert',
    ambientColor: '#3b0d1e',
    ambientIntensity: 0.35,
    keyColor: '#fb7185',
    keyIntensity: 1.3,
    rimColor: '#ef4444',
    rimIntensity: 1.6
  },
  'daylight-crisp': {
    name: 'Crisp Afternoon Daylight',
    ambientColor: '#93c5fd',
    ambientIntensity: 0.75,
    keyColor: '#fffbeb',
    keyIntensity: 1.8,
    rimColor: '#38bdf8',
    rimIntensity: 0.55
  }
};

function matchCharacterProfile(scriptName, savedCharacters) {
  const clean = scriptName.trim().toLowerCase();
  // Exact or first-name / last-name match
  let match = savedCharacters.find((c) => {
    const n = c.name.toLowerCase();
    return n === clean || n.split(/\s+/).includes(clean);
  });
  if (match) return match;

  // Deterministic fallback to a saved character if none matched by name
  if (savedCharacters.length > 0) {
    let hash = 0;
    for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) | 0;
    return savedCharacters[Math.abs(hash) % savedCharacters.length];
  }
  return null;
}

function getSlotPosition(index, total) {
  if (total <= 1) return { x: 0, y: 0, z: 0 };
  const spacing = 1.65;
  const startX = -((total - 1) * spacing) / 2;
  return {
    x: Number((startX + index * spacing).toFixed(2)),
    y: 0,
    z: index % 2 === 0 ? 0 : -0.45
  };
}

export function planEpisodeFromAnalysis(analysis, savedCharacters = []) {
  const shots = [];
  let cursorTime = 0;

  for (const scene of analysis.scenes || []) {
    const sceneCharProfiles = scene.characters
      .map((name) => ({ scriptName: name, profile: matchCharacterProfile(name, savedCharacters) }))
      .filter((item) => item.profile);

    // Deduplicate profiles while keeping order
    const uniqueProfiles = [];
    const seenIds = new Set();
    for (const item of sceneCharProfiles) {
      if (!seenIds.has(item.profile.id)) {
        seenIds.add(item.profile.id);
        uniqueProfiles.push(item.profile);
      }
    }
    if (uniqueProfiles.length === 0 && savedCharacters.length > 0) {
      uniqueProfiles.push(savedCharacters[0]);
    }

    const moodPreset = LIGHTING_MOODS[scene.mood] || LIGHTING_MOODS['mystery-85'];

    // 1. Establishing Wide Shot for each scene
    const estDuration = 3.5;
    shots.push({
      id: uid('shot'),
      shotNumber: shots.length + 1,
      sceneId: scene.id,
      sceneNumber: scene.sceneNumber,
      title: `S${scene.sceneNumber} Establishing — ${scene.location}`,
      startTime: Number(cursorTime.toFixed(2)),
      duration: estDuration,
      environment: scene.environmentPreset,
      timeOfDay: scene.timeOfDay,
      lightingOverride: { ...moodPreset },
      cameraAngle: 'wide',
      cameraMovement: 'dolly-in',
      cameraTargetPos: { x: 0, y: 1.25, z: 0 },
      characterPlacements: uniqueProfiles.map((p, idx) => ({
        characterId: p.id,
        position: getSlotPosition(idx, uniqueProfiles.length),
        rotationY: idx === 0 ? 0.25 : -0.25,
        animation: 'idle',
        expression: p.defaultExpression || 'neutral',
        isSpeaking: false
      })),
      dialogue: null,
      soundEffects: scene.soundEffects.slice(0, 2),
      provenance: 'rule-based'
    });
    cursorTime += estDuration;

    // 2. Shots for each dialogue/action event
    for (const ev of scene.events || []) {
      if (ev.type === 'sfx') continue;

      const dur = ev.duration || 3.5;
      let camAngle = ev.cameraSuggestion || 'medium';
      let camMove = 'static';
      let targetPos = { x: 0, y: 1.25, z: 0 };

      let speakerProfile = null;
      if (ev.type === 'dialogue') {
        speakerProfile = matchCharacterProfile(ev.characterName, savedCharacters);
        camMove = dur > 5 ? 'dolly-in' : 'static';
      } else {
        camMove = ev.animationHint === 'run' ? 'tracking' : 'pan-right';
      }

      const placements = uniqueProfiles.map((p, idx) => {
        const pos = getSlotPosition(idx, uniqueProfiles.length);
        const isSpeaker = speakerProfile && p.id === speakerProfile.id;
        if (isSpeaker) {
          targetPos = { x: pos.x, y: 1.25, z: pos.z };
        }
        return {
          characterId: p.id,
          position: pos,
          rotationY: idx === 0 ? 0.35 : -0.35,
          animation: ev.type === 'dialogue'
            ? (isSpeaker ? 'talk' : 'idle')
            : (ev.animationHint || 'idle'),
          expression: isSpeaker ? (ev.expression || 'neutral') : (ev.expression || 'neutral'),
          isSpeaking: Boolean(isSpeaker)
        };
      });

      shots.push({
        id: uid('shot'),
        shotNumber: shots.length + 1,
        sceneId: scene.id,
        sceneNumber: scene.sceneNumber,
        title: ev.type === 'dialogue'
          ? `S${scene.sceneNumber} ${ev.characterName}: "${ev.text.slice(0, 28)}${ev.text.length > 28 ? '...' : ''}"`
          : `S${scene.sceneNumber} Action: ${ev.text.slice(0, 30)}`,
        startTime: Number(cursorTime.toFixed(2)),
        duration: dur,
        environment: scene.environmentPreset,
        timeOfDay: scene.timeOfDay,
        lightingOverride: { ...moodPreset },
        cameraAngle: camAngle,
        cameraMovement: camMove,
        cameraTargetPos: targetPos,
        characterPlacements: placements,
        dialogue: ev.type === 'dialogue'
          ? { characterName: ev.characterName, text: ev.text, expression: ev.expression }
          : null,
        soundEffects: scene.soundEffects,
        provenance: 'rule-based'
      });

      cursorTime += dur;
    }
  }

  return {
    shots,
    totalDuration: Number(cursorTime.toFixed(2))
  };
}

export function renderStoryboardCardToCanvas(canvas, shot, characters = []) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // Cinematic 1980s twilight gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (shot.timeOfDay === 'day') {
    grad.addColorStop(0, '#1e3a5f');
    grad.addColorStop(1, '#334155');
  } else {
    grad.addColorStop(0, '#070b17');
    grad.addColorStop(0.65, '#17142b');
    grad.addColorStop(1, '#2a1226');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Camera framing guides
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Silhouettes for characters in shot
  const pls = shot.characterPlacements || [];
  pls.forEach((pl, i) => {
    const prof = characters.find((c) => c.id === pl.characterId);
    const cx = w / 2 + (i - (pls.length - 1) / 2) * 56;
    const cy = h * 0.62;
    ctx.fillStyle = prof?.palette?.jacket || '#ff4d6d';
    ctx.beginPath();
    ctx.arc(cx, cy - 28, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 14, cy - 14, 28, 42);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(prof?.name?.split(' ')[0] || 'Char', cx, cy + 42);
  });

  // Top metadata
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(14, 14, w - 28, 26);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`SHOT ${shot.shotNumber} • ${shot.cameraAngle.toUpperCase()} • ${shot.cameraMovement}`, 20, 31);

  // Dialogue subtitle
  if (shot.dialogue) {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(14, h - 46, w - 28, 32);
    ctx.fillStyle = '#fde68a';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${shot.dialogue.characterName}: "${shot.dialogue.text.slice(0, 48)}"`, w / 2, h - 25);
  }
}
