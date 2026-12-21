import * as THREE from 'three';

export const ENVIRONMENT_PRESETS = [
  { id: 'suburban-street-night', name: 'Suburban Street (Night)' },
  { id: 'basement-lab', name: 'Basement Radio Lab' },
  { id: 'pinecrest-woods', name: 'Pinecrest Woods' },
  { id: 'school-hallway', name: 'High School Hallway' },
  { id: 'open-stage', name: 'Studio Grid Stage' }
];

export class EnvironmentBuilder {
  constructor(scene) {
    this.scene = scene;
    this.envGroup = new THREE.Group();
    this.envGroup.name = 'EnvironmentGroup';
    this.scene.add(this.envGroup);

    this.rainSystem = null;
    this.dustSystem = null;
    this.flickerLights = [];
    this.currentPreset = null;
  }

  clear() {
    while (this.envGroup.children.length > 0) {
      const child = this.envGroup.children[0];
      this.envGroup.remove(child);
      child.traverse?.((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    this.rainSystem = null;
    this.dustSystem = null;
    this.flickerLights = [];
  }

  build(envConfig = {}, particleMultiplier = 1.0) {
    this.clear();
    const preset = envConfig.preset || 'suburban-street-night';
    this.currentPreset = preset;

    const timeOfDay = envConfig.timeOfDay || 'night';
    const skyColors = {
      night: '#060914',
      dusk: '#1f1635',
      dawn: '#2e294e',
      day: '#4a7ba6'
    };
    const skyHex = envConfig.skyColor || skyColors[timeOfDay] || '#060914';
    this.scene.background = new THREE.Color(skyHex);

    const fogDensity = envConfig.fogDensity ?? (timeOfDay === 'day' ? 0.008 : 0.032);
    if (fogDensity > 0.001) {
      this.scene.fog = new THREE.FogExp2(skyHex, fogDensity);
    } else {
      this.scene.fog = null;
    }

    // Skybox stars/clouds dome
    if (timeOfDay === 'night' || timeOfDay === 'dusk') {
      this._buildStars(Math.floor(180 * particleMultiplier));
    }

    switch (preset) {
      case 'suburban-street-night':
        this._buildSuburbanStreet();
        break;
      case 'basement-lab':
        this._buildBasementLab();
        break;
      case 'pinecrest-woods':
        this._buildWoods();
        break;
      case 'school-hallway':
        this._buildHallway();
        break;
      default:
        this._buildOpenStage();
        break;
    }

    if ((envConfig.weather === 'rain' || envConfig.weather === 'storm') || (envConfig.rainIntensity || 0) > 0.05) {
      const intensity = envConfig.rainIntensity || 0.5;
      this._buildRain(Math.floor(450 * intensity * particleMultiplier));
    }
    if ((envConfig.smokeIntensity || 0) > 0.05 || envConfig.weather === 'fog') {
      this._buildAtmosphericSpores(Math.floor(140 * particleMultiplier));
    }
  }

  _buildStars(count) {
    if (count <= 0) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 45;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 4;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: '#cbd5e1', size: 0.22, transparent: true, opacity: 0.75 });
    this.envGroup.add(new THREE.Points(geo, mat));
  }

  _buildPineTree(x, z, scale = 1) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 1.8, 7),
      new THREE.MeshStandardMaterial({ color: '#2c1e16', roughness: 0.9 })
    );
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    g.add(trunk);

    const foliageMat = new THREE.MeshStandardMaterial({ color: '#0f291e', roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3 - i * 0.28, 1.9, 8), foliageMat);
      cone.position.y = 2.0 + i * 1.15;
      cone.castShadow = true;
      g.add(cone);
    }
    this.envGroup.add(g);
  }

  _buildStreetlight(x, z, flicker = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.65, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 4.4, 12), poleMat);
    pole.position.y = 2.2;
    pole.castShadow = true;
    g.add(pole);

    const dir = x < 0 ? 1 : -1;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.85, 4, 8), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(dir * 0.42, 4.35, 0);
    g.add(arm);

    const hood = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.16, 14, 1, true),
      poleMat
    );
    hood.position.set(dir * 0.82, 4.32, 0);
    g.add(hood);

    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd584' });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), bulbMat);
    bulb.position.set(dir * 0.82, 4.24, 0);
    g.add(bulb);

    const coneMat = new THREE.MeshBasicMaterial({
      color: '#ffb74d',
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1.7, 4.2, 18, 1, true), coneMat);
    beamCone.position.set(dir * 0.82, 2.15, 0);
    g.add(beamCone);

    const light = new THREE.PointLight('#ffb74d', 3.4, 15, 1.5);
    light.position.copy(bulb.position);
    g.add(light);

    if (flicker) {
      this.flickerLights.push({ light, bulbMat, baseIntensity: 3.4 });
    }
    this.envGroup.add(g);
  }

  _buildHouse(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 3.2, 4.4),
      new THREE.MeshStandardMaterial({ color: '#273043', roughness: 0.85 })
    );
    wall.position.y = 1.6;
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.1, 1.8, 4),
      new THREE.MeshStandardMaterial({ color: '#171923', roughness: 0.9 })
    );
    roof.position.y = 4.1;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);

    const winMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    const win1 = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.95), winMat);
    win1.position.set(-1.3, 1.8, 2.21);
    const win2 = win1.clone();
    win2.position.x = 1.3;
    g.add(win1, win2);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.9, 0.1),
      new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.7 })
    );
    door.position.set(0, 0.95, 2.22);
    g.add(door);

    this.envGroup.add(g);
  }

  _buildSuburbanStreet() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 56),
      new THREE.MeshStandardMaterial({ color: '#1b2230', roughness: 0.35, metalness: 0.15 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.015;
    road.receiveShadow = true;
    this.envGroup.add(road);

    // Dashed center line
    const lineMat = new THREE.MeshBasicMaterial({ color: '#eab308' });
    for (let z = -22; z <= 22; z += 3.2) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.4), lineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.025, z);
      this.envGroup.add(dash);
    }

    this._buildStreetlight(-3.6, -4, true);
    this._buildStreetlight(3.6, 5, false);
    this._buildStreetlight(-3.6, 14, false);

    this._buildHouse(-8.5, -6, Math.PI / 2);
    this._buildHouse(8.5, 4, -Math.PI / 2);

    const treeCoords = [
      [-6.5, 2], [-7.8, 8], [-6.2, -13],
      [6.8, -5], [7.5, -11], [6.5, 12]
    ];
    treeCoords.forEach(([x, z], i) => this._buildPineTree(x, z, 0.9 + (i % 3) * 0.2));
  }

  _buildBasementLab() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshStandardMaterial({ color: '#29201a', roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.envGroup.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#1e2430', roughness: 0.9 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14, 4.2, 0.3), wallMat);
    backWall.position.set(0, 2.1, -5.5);
    backWall.receiveShadow = true;
    this.envGroup.add(backWall);

    const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.2, 14), wallMat);
    sideWallL.position.set(-6.5, 2.1, 0);
    this.envGroup.add(sideWallL);

    // Desk + CRT Oscilloscope
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 1.3),
      new THREE.MeshStandardMaterial({ color: '#452c1e', roughness: 0.75 })
    );
    desk.position.set(0, 0.45, -3.5);
    desk.castShadow = true;
    desk.receiveShadow = true;
    this.envGroup.add(desk);

    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.58, 0.55),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 })
    );
    monitor.position.set(-0.4, 1.19, -3.5);
    this.envGroup.add(monitor);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.42),
      new THREE.MeshBasicMaterial({ color: '#22d3ee' })
    );
    screen.position.set(-0.4, 1.19, -3.22);
    this.envGroup.add(screen);

    const deskLampLight = new THREE.PointLight('#ffaa55', 2.6, 10);
    deskLampLight.position.set(0.9, 1.7, -3.2);
    this.envGroup.add(deskLampLight);

    const crtGlow = new THREE.PointLight('#22d3ee', 1.4, 6);
    crtGlow.position.set(-0.4, 1.2, -2.9);
    this.envGroup.add(crtGlow);
  }

  _buildWoods() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(65, 65),
      new THREE.MeshStandardMaterial({ color: '#0c1612', roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const dist = 5.5 + (i % 4) * 3.2;
      this._buildPineTree(Math.cos(angle) * dist, Math.sin(angle) * dist, 0.95 + (i % 3) * 0.25);
    }

    // Crimson anomaly glow in the distance
    const portalGlow = new THREE.PointLight('#ff2e63', 4.5, 18);
    portalGlow.position.set(0, 1.8, -11);
    this.envGroup.add(portalGlow);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#ff2e63' })
    );
    orb.position.set(0, 1.8, -11);
    this.envGroup.add(orb);
  }

  _buildHallway() {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 28),
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.envGroup.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: '#2b3445', roughness: 0.8 });
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.8, 28), wallMat);
    wallL.position.set(-3.2, 1.9, 0);
    const wallR = wallL.clone();
    wallR.position.x = 3.2;
    this.envGroup.add(wallL, wallR);

    const lockerMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', metalness: 0.4, roughness: 0.5 });
    for (let z = -10; z <= 10; z += 1.2) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.1, 1.05), lockerMat);
      l.position.set(-2.8, 1.05, z);
      this.envGroup.add(l);
    }
  }

  _buildOpenStage() {
    const grid = new THREE.GridHelper(30, 30, 0x38bdf8, 0x1e293b);
    this.envGroup.add(grid);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    this.envGroup.add(floor);
  }

  _buildRain(count) {
    if (count <= 0) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 24;
      pos[i * 3 + 1] = Math.random() * 12;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#93c5fd',
      size: 0.08,
      transparent: true,
      opacity: 0.55
    });
    this.rainSystem = new THREE.Points(geo, mat);
    this.envGroup.add(this.rainSystem);
  }

  _buildAtmosphericSpores(count) {
    if (count <= 0) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 20;
      pos[i * 3 + 1] = 0.2 + Math.random() * 5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#fda4af',
      size: 0.07,
      transparent: true,
      opacity: 0.45
    });
    this.dustSystem = new THREE.Points(geo, mat);
    this.envGroup.add(this.dustSystem);
  }

  update(time, dt) {
    if (this.rainSystem) {
      const attr = this.rainSystem.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - dt * 11;
        if (y < 0) y = 12;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
    if (this.dustSystem) {
      const attr = this.dustSystem.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + Math.sin(time + i) * dt * 0.25;
        if (y > 5.5) y = 0.3;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
    for (const fl of this.flickerLights) {
      const wave = Math.sin(time * 19) * Math.sin(time * 7.3);
      const factor = wave > 0.65 ? 0.2 : 1.0;
      fl.light.intensity = fl.baseIntensity * factor;
    }
  }
}
