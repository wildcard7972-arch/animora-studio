import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeScript } from '../js/ai/scriptAnalyzer.js';
import { planEpisodeFromAnalysis } from '../js/ai/scenePlanner.js';
import { SAMPLE_EPISODE_SCRIPT, createStarterCharacters } from '../js/core/state.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

console.log('1. Testing Script Analyzer on sample episode...');
const analysis = analyzeScript(SAMPLE_EPISODE_SCRIPT);
assert.equal(analysis.title, 'ECHOES ON PINECREST RIDGE');
assert.equal(analysis.scenes.length, 3, 'Should extract 3 scenes');
assert.ok(analysis.scenes[0].characters.includes('KIP'), 'Scene 1 should include KIP');
assert.ok(analysis.scenes[0].soundEffects.length > 0, 'Scene 1 should detect SFX');
assert.equal(analysis.scenes[1].environmentPreset, 'basement-lab', 'Scene 2 should map to basement-lab');
assert.equal(analysis.scenes[2].environmentPreset, 'pinecrest-woods', 'Scene 3 should map to pinecrest-woods');

console.log('2. Testing Scene Planner with identity-locked starter characters...');
const chars = createStarterCharacters();
const plan = planEpisodeFromAnalysis(analysis, chars);
assert.ok(plan.shots.length >= 9, `Expected >= 9 shots, got ${plan.shots.length}`);
assert.ok(plan.totalDuration > 25, `Expected duration > 25s, got ${plan.totalDuration}`);
assert.ok(plan.shots.every((s) => s.characterPlacements.length > 0), 'Every shot must place at least 1 character');

console.log('3. Verifying all Service Worker CORE_ASSETS exist on disk...');
const swCode = fs.readFileSync(path.join(rootDir, 'service-worker.js'), 'utf8');
const assetMatches = [...swCode.matchAll(/'(\.[^']+)'/g)].map((m) => m[1]);
for (const rel of assetMatches) {
  if (rel === './') continue;
  const full = path.join(rootDir, rel.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(full), `Missing SW asset: ${rel}`);
}

console.log('All unit & integrity tests PASSED!');
