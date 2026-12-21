import { uid } from '../core/utils.js';

const EXPRESSION_KEYWORDS = {
  scared: ['scared', 'terrified', 'afraid', 'nervous', 'panic', 'trembling', 'frightened'],
  angry: ['angry', 'furious', 'yells', 'shouts', 'mad', 'determined', 'stern'],
  surprised: ['surprised', 'shocked', 'gasps', 'amazed', 'wide-eyed', 'stunned'],
  happy: ['happy', 'smiling', 'laughs', 'relieved', 'excited', 'grinning'],
  sad: ['sad', 'crying', 'sorrow', 'heartbroken', 'tears', 'quietly'],
  focused: ['focused', 'intense', 'whispering', 'concentrating', 'careful'],
  serious: ['serious', 'grim', 'cold', 'warning']
};

const MOOD_KEYWORDS = {
  'crimson-alert': ['blood', 'crimson', 'monster', 'attack', 'scream', 'danger', 'alarm', 'portal', 'anomaly'],
  'warm-nostalgia': ['home', 'kitchen', 'warm', 'sunlight', 'morning', 'lamp', 'nostalgic', 'living room'],
  'daylight-crisp': ['day', 'afternoon', 'noon', 'bright', 'sunny', 'schoolyard'],
  'mystery-85': ['night', 'fog', 'mist', 'static', 'radio', 'shadow', 'woods', 'dark', 'streetlight']
};

const SFX_KEYWORDS = [
  { match: /thunder|lightning|storm/i, sfx: 'thunder-rumble' },
  { match: /rain|drizzle|pouring/i, sfx: 'rain-ambience' },
  { match: /static|radio|transmission|morse/i, sfx: 'radio-static' },
  { match: /synth|drone|pulse|hum/i, sfx: 'synth-drone' },
  { match: /footstep|walk|run|twig|snap/i, sfx: 'footsteps-twigs' },
  { match: /door|creak|slam/i, sfx: 'door-creak' },
  { match: /geiger|click|beep/i, sfx: 'geiger-clicks' }
];

function detectExpression(text) {
  const lower = (text || '').toLowerCase();
  for (const [expr, words] of Object.entries(EXPRESSION_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return expr;
  }
  return 'neutral';
}

function detectMood(text, timeOfDay) {
  const lower = (text || '').toLowerCase();
  for (const [mood, words] of Object.entries(MOOD_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return mood;
  }
  return timeOfDay === 'day' ? 'daylight-crisp' : 'mystery-85';
}

function detectEnvironment(locationText) {
  const l = (locationText || '').toLowerCase();
  if (/lab|basement|radio|room|house|kitchen|garage|office|bedroom/.test(l)) return 'basement-lab';
  if (/wood|forest|trail|creek|park|trees|camp/.test(l)) return 'pinecrest-woods';
  if (/school|hallway|corridor|locker|class/.test(l)) return 'school-hallway';
  if (/street|road|town|avenue|suburb|neighborhood|alley/.test(l)) return 'suburban-street-night';
  return 'suburban-street-night';
}

function detectTimeOfDay(header) {
  const u = (header || '').toUpperCase();
  if (u.includes('DAWN') || u.includes('SUNRISE')) return 'dawn';
  if (u.includes('DUSK') || u.includes('SUNSET') || u.includes('EVENING')) return 'dusk';
  if (u.includes('DAY') || u.includes('AFTERNOON') || u.includes('MORNING')) return 'day';
  return 'night';
}

function detectSFX(text) {
  const found = [];
  for (const item of SFX_KEYWORDS) {
    if (item.match.test(text)) found.push(item.sfx);
  }
  return [...new Set(found)];
}

export function analyzeScript(rawScript) {
  const lines = String(rawScript || '').split(/\r?\n/);
  let title = 'Untitled Episode';
  const scenes = [];
  let currentScene = null;
  let pendingSpeaker = null;
  let pendingExpression = 'neutral';

  const sceneHeaderRegex = /^(?:SCENE\s+(\d+)\s*[-–:]\s*)?((?:INT|EXT|INT\/EXT)\.?\s+[^-\n]+(?:\s*[-–]\s*[A-Z\s]+)?)$/i;
  const altSceneRegex = /^SCENE\s+(\d+)\s*[-–:]?\s*(.*)$/i;
  const speakerRegex = /^([A-Z][A-Z0-9\s.'-]{1,24})$/;
  const parenRegex = /^\(([^)]+)\)$/;
  const sfxLineRegex = /^SFX\s*:\s*(.+)$/i;

  const ensureScene = (headerLine, numFallback) => {
    const timeOfDay = detectTimeOfDay(headerLine);
    const scene = {
      id: uid('scn'),
      sceneNumber: numFallback,
      header: headerLine.trim(),
      location: headerLine.replace(/^(?:SCENE\s+\d+\s*[-–:]\s*)/i, '').trim(),
      environmentPreset: detectEnvironment(headerLine),
      timeOfDay,
      mood: detectMood(headerLine, timeOfDay),
      characters: new Set(),
      events: [],
      soundEffects: [],
      environmentalDescriptions: []
    };
    scenes.push(scene);
    currentScene = scene;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      pendingSpeaker = null;
      pendingExpression = 'neutral';
      continue;
    }

    if (/^TITLE\s*:/i.test(line)) {
      title = line.replace(/^TITLE\s*:/i, '').trim() || title;
      continue;
    }
    if (/^EPISODE\s*:/i.test(line)) {
      continue;
    }

    const m1 = line.match(sceneHeaderRegex);
    const m2 = !m1 ? line.match(altSceneRegex) : null;
    if (m1 || m2) {
      pendingSpeaker = null;
      const num = Number((m1 && m1[1]) || (m2 && m2[1])) || scenes.length + 1;
      const header = (m1 && m1[2]) || (m2 && m2[2]) || `SCENE ${num}`;
      ensureScene(header, num);
      continue;
    }

    if (!currentScene) {
      ensureScene('EXT. PINECREST STREET - NIGHT', 1);
    }

    const sfxMatch = line.match(sfxLineRegex);
    if (sfxMatch) {
      const sfxList = detectSFX(sfxMatch[1]);
      currentScene.soundEffects.push(...sfxList);
      currentScene.events.push({
        type: 'sfx',
        text: sfxMatch[1],
        sfxIds: sfxList
      });
      continue;
    }

    if (pendingSpeaker) {
      const paren = line.match(parenRegex);
      if (paren) {
        pendingExpression = detectExpression(paren[1]);
        continue;
      }
      // Dialogue line
      const words = line.split(/\s+/).length;
      const estDuration = Math.max(2.5, Math.min(12, words * 0.42 + 1.1));
      currentScene.characters.add(pendingSpeaker);
      currentScene.events.push({
        type: 'dialogue',
        characterName: pendingSpeaker,
        expression: pendingExpression,
        text: line,
        duration: Number(estDuration.toFixed(1)),
        cameraSuggestion: words > 12 ? 'medium' : 'close-up'
      });
      continue;
    }

    // Check if line is a character cue
    if (speakerRegex.test(line) && !/^(FADE|CUT|DISSOLVE|THE END|CONTINUED)/.test(line)) {
      pendingSpeaker = line.replace(/\s*\(.*\)$/, '').trim();
      pendingExpression = 'neutral';
      currentScene.characters.add(pendingSpeaker);
      continue;
    }

    // Action / environmental description
    currentScene.environmentalDescriptions.push(line);
    const sfxInAction = detectSFX(line);
    if (sfxInAction.length) currentScene.soundEffects.push(...sfxInAction);

    // Extract any capitalized character names mentioned in action
    const caps = line.match(/\b[A-Z]{3,14}\b/g) || [];
    caps.forEach((c) => {
      if (!['EXT', 'INT', 'NIGHT', 'DAY', 'SFX', 'THE', 'AND', 'MORSE'].includes(c)) {
        currentScene.characters.add(c);
      }
    });

    // Update mood if strong cues appear
    const detectedMood = detectMood(line, currentScene.timeOfDay);
    if (detectedMood === 'crimson-alert') currentScene.mood = 'crimson-alert';

    let actionAnim = 'idle';
    let camHint = 'wide';
    const lower = line.toLowerCase();
    if (/\b(run|runs|running|sprint|hurry|hurries|chase)\b/.test(lower)) {
      actionAnim = 'run';
      camHint = 'tracking';
    } else if (/\b(walk|walks|walking|step|steps|enter|approaches)\b/.test(lower)) {
      actionAnim = 'walk';
      camHint = 'wide';
    } else if (/\b(flashlight|beam|shines|aim)\b/.test(lower)) {
      actionAnim = 'flashlight-aim';
      camHint = 'over-the-shoulder';
    } else if (/\b(look|looks|turns|turn|glances)\b/.test(lower)) {
      actionAnim = 'look-around';
      camHint = 'medium';
    } else if (/\b(sit|sits|sitting)\b/.test(lower)) {
      actionAnim = 'sit';
      camHint = 'medium';
    } else if (/\b(jump|jumps|leaps)\b/.test(lower)) {
      actionAnim = 'jump';
      camHint = 'low-angle';
    }

    currentScene.events.push({
      type: 'action',
      text: line,
      animationHint: actionAnim,
      cameraSuggestion: camHint,
      expression: detectExpression(line),
      duration: 3.5
    });
  }

  return {
    title,
    provenance: 'rule-based',
    analyzedAt: Date.now(),
    sceneCount: scenes.length,
    scenes: scenes.map((s) => ({
      ...s,
      characters: Array.from(s.characters),
      soundEffects: [...new Set(s.soundEffects)]
    }))
  };
}
