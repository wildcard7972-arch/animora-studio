export const AI_CAPABILITY_REPORT = [
  {
    feature: 'Script Analysis & Scene Planning',
    status: 'Working Offline (Rule-Based) + Optional Free Cloud LLM',
    honestNote: 'Runs 100% locally via deterministic screenplay parser. Optional free-tier Gemini/Groq/Ollama endpoint can enhance camera & mood suggestions when online.'
  },
  {
    feature: '3D Character Animation & Lip-Sync',
    status: 'Working Offline (Procedural + GLB AnimationMixer)',
    honestNote: 'Uses Three.js skeletal rigs, procedural motion clips, and amplitude-driven mouth movement. No cloud GPU required.'
  },
  {
    feature: 'Text-to-3D Mesh / Diffusion Video on Phone',
    status: 'Not Feasible Locally on Smartphone',
    honestNote: 'Diffusion video & neural 3D mesh generation require 8–24 GB desktop/cloud VRAM. Alternative: import free GLB models (Sketchfab/Mixamo/Poly Pizza) or use built-in customizable 3D rigs.'
  },
  {
    feature: 'Voice-to-Script Dictation (STT)',
    status: 'Browser-Dependent (Web Speech API)',
    honestNote: 'Supported in Android Chrome when online via Google Speech Recognition; falls back cleanly to manual script paste offline.'
  }
];

export async function enhanceScriptWithOptionalAI(rawScript, aiConfig) {
  if (!aiConfig || aiConfig.mode === 'rule-based') {
    return { enhanced: false, provenance: 'rule-based', reason: 'Offline rule-based mode selected.' };
  }
  if (!navigator.onLine) {
    return { enhanced: false, provenance: 'rule-based', reason: 'Device is offline; using rule-based analyzer.' };
  }
  if (!aiConfig.endpoint && !aiConfig.apiKey) {
    return { enhanced: false, provenance: 'rule-based', reason: 'No optional free endpoint or API key configured.' };
  }

  // Optional user-configured OpenAI-compatible / Ollama / Gemini-compatible endpoint
  try {
    const endpoint = aiConfig.endpoint.trim();
    if (!endpoint) {
      return { enhanced: false, provenance: 'rule-based', reason: 'Endpoint URL is empty.' };
    }
    const headers = { 'Content-Type': 'application/json' };
    if (aiConfig.apiKey) {
      headers['Authorization'] = `Bearer ${aiConfig.apiKey.trim()}`;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: aiConfig.model || 'llama3',
        messages: [
          {
            role: 'system',
            content: 'You are a 3D animation director. Return concise JSON with cameraSuggestions and moodNotes for this script.'
          },
          { role: 'user', content: rawScript.slice(0, 4000) }
        ]
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || JSON.stringify(data).slice(0, 600);
    return {
      enhanced: true,
      provenance: 'ai-assisted',
      notes: content
    };
  } catch (err) {
    return {
      enhanced: false,
      provenance: 'rule-based',
      reason: `Optional AI endpoint unavailable (${err.message}); fell back to rule-based.`
    };
  }
}

export function startVoiceDictation({ onResult, onError, onEnd }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    onError?.('Web Speech API is not supported in this browser.');
    return null;
  }
  const rec = new SpeechRec();
  rec.lang = 'en-US';
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = (e) => {
    const transcript = Array.from(e.results)
      .slice(e.resultIndex)
      .map((r) => r[0].transcript)
      .join(' ');
    onResult?.(transcript);
  };
  rec.onerror = (e) => onError?.(e.error || 'Speech recognition error');
  rec.onend = () => onEnd?.();
  rec.start();
  return rec;
}
