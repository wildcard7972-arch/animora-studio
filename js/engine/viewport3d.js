import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { QUALITY_PRESETS } from '../core/state.js';
import { EnvironmentBuilder } from './environmentBuilder.js';
import { LightingRig } from './lightingRig.js';
import { instantiateCharacter } from './characterRig.js';
import { AnimationEngine } from './animationEngine.js';
import { applyCameraShot } from './cameraRig.js';

export class Viewport3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 140);
    this.camera.position.set(0, 1.8, 5.2);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 1.1, 0);

    this.envBuilder = new EnvironmentBuilder(this.scene);
    this.lightingRig = new LightingRig(this.scene);
    this.animEngine = new AnimationEngine();

    this.characterGroup = new THREE.Group();
    this.characterGroup.name = 'CharactersGroup';
    this.scene.add(this.characterGroup);

    this.activeCharacters = new Map(); // charId -> { profile, rig, placement }
    this.quality = 'medium';
    this.manualCameraOverride = false;

    this._rafId = null;
    this._lastFrameMs = performance.now();
    this._clockTime = 0;
    this._onTick = null;
    this._currentShot = null;
    this._shotLocalTime = 0;

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.warn('WebGL context lost — pausing render loop');
    });

    this.resize();
  }

  setQuality(qualityKey) {
    const preset = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.medium;
    this.quality = qualityKey;
    this.renderer.setPixelRatio(preset.pixelRatio);
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(320, parent.clientWidth);
    const h = Math.max(180, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  applyEnvironment(envConfig) {
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.medium;
    this.envBuilder.build(envConfig, preset.particleMultiplier);
  }

  applyLighting(lightConfig) {
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.medium;
    this.lightingRig.apply(lightConfig, preset.shadowMapSize, preset.shadowsEnabled);
    this.renderer.toneMappingExposure = lightConfig?.exposure ?? 1.1;
  }

  async syncCharacters(placements = [], allProfiles = []) {
    const desiredIds = new Set(placements.map((p) => p.characterId));

    // Remove unused
    for (const [id, entry] of this.activeCharacters.entries()) {
      if (!desiredIds.has(id)) {
        this.characterGroup.remove(entry.rig.root);
        this.activeCharacters.delete(id);
      }
    }

    // Add or update
    for (const pl of placements) {
      const profile = allProfiles.find((c) => c.id === pl.characterId);
      if (!profile) continue;

      let entry = this.activeCharacters.get(pl.characterId);
      if (!entry) {
        const rig = await instantiateCharacter(profile);
        this.characterGroup.add(rig.root);
        entry = { profile, rig, placement: pl };
        this.activeCharacters.set(pl.characterId, entry);
      } else {
        entry.placement = pl;
      }

      const pos = pl.position || { x: 0, y: 0, z: 0 };
      entry.rig.root.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
      entry.rig.root.rotation.y = pl.rotationY || 0;
    }
  }

  async loadShot(shot, project, allCharacters) {
    this._currentShot = shot;
    if (!shot) return;

    const envCfg = {
      ...(project.environment || {}),
      preset: shot.environment || project.environment?.preset || 'suburban-street-night',
      timeOfDay: shot.timeOfDay || project.environment?.timeOfDay || 'night'
    };
    this.applyEnvironment(envCfg);

    const lightCfg = {
      ...(project.lighting || {}),
      ...(shot.lightingOverride || {})
    };
    this.applyLighting(lightCfg);

    await this.syncCharacters(shot.characterPlacements || [], allCharacters);

    if (!this.manualCameraOverride) {
      applyCameraShot(this.camera, this.controls, shot, 0, 0);
    }
  }

  renderAtTime(localTime = 0, dt = 0.033) {
    this._shotLocalTime = localTime;
    this._clockTime += dt;

    for (const entry of this.activeCharacters.values()) {
      const pl = entry.placement || {};
      this.animEngine.updateCharacter(entry.rig, localTime, dt, {
        animation: pl.animation || 'idle',
        expression: pl.expression || 'neutral',
        isSpeaking: Boolean(pl.isSpeaking),
        pose: pl.pose || null
      });
    }

    this.envBuilder.update(localTime, dt);

    if (this._currentShot && !this.manualCameraOverride) {
      const dur = Math.max(0.5, this._currentShot.duration || 4);
      const progress = Math.min(1, Math.max(0, localTime / dur));
      applyCameraShot(this.camera, this.controls, this._currentShot, progress, localTime);
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
  }

  startLoop(onTick) {
    this._onTick = onTick;
    if (this._rafId) cancelAnimationFrame(this._rafId);

    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.medium;
    const minFrameMs = 1000 / (preset.fpsCap || 30);

    const loop = (now) => {
      this._rafId = requestAnimationFrame(loop);
      const elapsed = now - this._lastFrameMs;
      if (elapsed < minFrameMs) return;
      const dt = Math.min(0.1, elapsed / 1000);
      this._lastFrameMs = now;

      if (this._onTick) {
        this._onTick(dt);
      } else {
        this.renderAtTime(this._clockTime + dt, dt);
      }
    };
    this._rafId = requestAnimationFrame(loop);
  }

  stopLoop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  captureThumbnailDataURL() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/jpeg', 0.72);
  }

  exportSceneAsGLB() {
    const exporter = new GLTFExporter();
    return new Promise((resolve, reject) => {
      exporter.parse(
        this.scene,
        (result) => {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          resolve(blob);
        },
        (err) => reject(err),
        { binary: true }
      );
    });
  }
}
