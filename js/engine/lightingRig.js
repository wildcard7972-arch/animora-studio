import * as THREE from 'three';

export const LIGHTING_MOODS = {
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

export class LightingRig {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'LightingRig';
    this.scene.add(this.group);

    this.ambient = new THREE.AmbientLight('#3b4f7a', 0.4);
    this.hemi = new THREE.HemisphereLight('#60a5fa', '#0f172a', 0.35);

    this.keyLight = new THREE.DirectionalLight('#ffd6a5', 1.3);
    this.keyLight.position.set(6, 10, 6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 35;
    const d = 10;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;

    this.rimLight = new THREE.SpotLight('#ff3b6b', 2.2, 24, Math.PI / 4, 0.5);
    this.rimLight.position.set(-5, 5, -6);

    this.group.add(this.ambient, this.hemi, this.keyLight, this.rimLight);
  }

  apply(config = {}, shadowMapSize = 1024, shadowsEnabled = true) {
    this.ambient.color.set(config.ambientColor || '#3b4f7a');
    this.ambient.intensity = config.ambientIntensity ?? 0.38;

    this.keyLight.color.set(config.keyColor || '#ffd6a5');
    this.keyLight.intensity = config.keyIntensity ?? 1.25;
    this.keyLight.castShadow = Boolean(shadowsEnabled);
    if (this.keyLight.shadow.mapSize.width !== shadowMapSize) {
      this.keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    this.rimLight.color.set(config.rimColor || '#ff3b6b');
    this.rimLight.intensity = (config.rimIntensity ?? 1.1) * 2.0;
  }
}
