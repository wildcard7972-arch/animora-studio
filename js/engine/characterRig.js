import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { db } from '../core/db.js';

const gltfLoader = new GLTFLoader();
const glbCache = new Map();

export async function loadGLBFromAssetId(assetId) {
  if (!assetId) return null;
  if (glbCache.has(assetId)) {
    const cached = glbCache.get(assetId);
    return {
      scene: SkeletonUtils.clone(cached.scene),
      animations: cached.animations
    };
  }
  const asset = await db.getAsset(assetId);
  if (!asset || !asset.buffer) return null;

  return new Promise((resolve, reject) => {
    gltfLoader.parse(
      asset.buffer,
      '',
      (gltf) => {
        glbCache.set(assetId, gltf);
        resolve({
          scene: SkeletonUtils.clone(gltf.scene),
          animations: gltf.animations || []
        });
      },
      (err) => reject(err)
    );
  });
}

export function buildProceduralCharacter(profile) {
  const p = profile || {};
  const pal = p.palette || {
    skin: '#f0c4a0',
    hair: '#3d251e',
    jacket: '#c2410c',
    shirt: '#e2e8f0',
    pants: '#1e3a5f',
    shoes: '#111827',
    accent: '#f59e0b'
  };
  const prop = p.proportions || {
    shoulderWidth: 1,
    torsoLength: 1,
    headScale: 1,
    limbThickness: 1
  };

  const root = new THREE.Group();
  root.name = `char_${p.id || 'procedural'}`;
  root.userData.characterId = p.id;
  root.userData.isProcedural = true;

  const scaleFactor = (p.height || 1.6) / 1.65;
  root.scale.setScalar(scaleFactor);

  const matSkin = new THREE.MeshStandardMaterial({ color: pal.skin, roughness: 0.65, metalness: 0.05 });
  const matHair = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.78, metalness: 0.08 });
  const matJacket = new THREE.MeshStandardMaterial({ color: pal.jacket, roughness: 0.6, metalness: 0.1 });
  const matShirt = new THREE.MeshStandardMaterial({ color: pal.shirt, roughness: 0.75 });
  const matPants = new THREE.MeshStandardMaterial({ color: pal.pants, roughness: 0.7 });
  const matShoes = new THREE.MeshStandardMaterial({ color: pal.shoes, roughness: 0.5, metalness: 0.15 });
  const matAccent = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.35,
    metalness: 0.3,
    emissive: pal.accent,
    emissiveIntensity: 0.18
  });

  const hips = new THREE.Group();
  hips.position.y = 0.88;
  root.add(hips);

  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.32 * prop.shoulderWidth, 0.16, 0.2),
    matPants
  );
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.08;
  hips.add(torso);

  const chestH = 0.44 * prop.torsoLength;
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.36 * prop.shoulderWidth, chestH, 0.22),
    matJacket
  );
  chest.position.y = chestH / 2;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  const shirtFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.14 * prop.shoulderWidth, chestH * 0.88, 0.228),
    matShirt
  );
  shirtFront.position.y = chestH / 2;
  torso.add(shirtFront);

  // Collar / scarf accent
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 0.06, 12),
    matAccent
  );
  collar.position.y = chestH + 0.02;
  torso.add(collar);

  // Head & Neck
  const neck = new THREE.Group();
  neck.position.y = chestH + 0.04;
  torso.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.14 * prop.headScale;
  head.scale.setScalar(prop.headScale);
  neck.add(head);

  const headMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.28, 0.25),
    matSkin
  );
  headMesh.castShadow = true;
  head.add(headMesh);

  // Eyes & Eyelids
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
  const eyelidMat = matSkin;

  const createEye = (x) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(x, 0.02, 0.126);
    const sclera = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.042), eyeWhiteMat);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12), pupilMat);
    pupil.position.z = 0.002;
    const lid = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.048), eyelidMat);
    lid.position.set(0, 0.024, 0.004);
    lid.scale.y = 0.05;
    eyeGroup.add(sclera, pupil, lid);
    return { eyeGroup, pupil, lid };
  };

  const leftEye = createEye(-0.058);
  const rightEye = createEye(0.058);
  head.add(leftEye.eyeGroup, rightEye.eyeGroup);

  // Eyebrows for expressions
  const browMat = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.8 });
  const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), browMat);
  leftBrow.position.set(-0.058, 0.062, 0.128);
  const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), browMat);
  rightBrow.position.set(0.058, 0.062, 0.128);
  head.add(leftBrow, rightBrow);

  // Mouth / Jaw
  const mouthMat = new THREE.MeshBasicMaterial({ color: '#3f151d' });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.016, 0.016), mouthMat);
  mouth.position.set(0, -0.068, 0.126);
  head.add(mouth);

  // Hair styles
  const hairGroup = new THREE.Group();
  head.add(hairGroup);
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.09, 0.275), matHair);
  hairTop.position.set(0, 0.135, -0.005);
  hairTop.castShadow = true;
  hairGroup.add(hairTop);

  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.07), matHair);
  hairBack.position.set(0, 0.03, -0.115);
  hairGroup.add(hairBack);

  if (p.hairStyle === 'bob') {
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.2), matHair);
    sideL.position.set(-0.135, 0.02, -0.02);
    const sideR = sideL.clone();
    sideR.position.x = 0.135;
    hairGroup.add(sideL, sideR);
  } else if (p.hairStyle === 'messy' || p.hairStyle === 'curly') {
    for (let i = 0; i < 4; i++) {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.08), matHair);
      tuft.position.set(-0.08 + i * 0.055, 0.17, 0.04);
      tuft.rotation.z = (i - 1.5) * 0.18;
      hairGroup.add(tuft);
    }
  }

  // Arms
  const thick = prop.limbThickness;
  const createArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.21 * prop.shoulderWidth + 0.03), chestH - 0.05, 0);
    torso.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.095 * thick, 0.28, 0.095 * thick),
      matJacket
    );
    upperArm.position.y = -0.12;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.26;
    shoulder.add(elbow);

    const foreArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.08 * thick, 0.24, 0.08 * thick),
      matSkin
    );
    foreArm.position.y = -0.11;
    foreArm.castShadow = true;
    elbow.add(foreArm);

    const hand = new THREE.Mesh(
      new THREE.BoxGeometry(0.075 * thick, 0.08, 0.075 * thick),
      matSkin
    );
    hand.position.y = -0.24;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };

  const leftArm = createArm(-1);
  const rightArm = createArm(1);

  // Legs
  const createLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1 * prop.shoulderWidth, -0.04, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12 * thick, 0.4, 0.12 * thick),
      matPants
    );
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.4;
    hip.add(knee);

    const shin = new THREE.Mesh(
      new THREE.BoxGeometry(0.105 * thick, 0.38, 0.105 * thick),
      matPants
    );
    shin.position.y = -0.19;
    shin.castShadow = true;
    knee.add(shin);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.12 * thick, 0.09, 0.19),
      matShoes
    );
    shoe.position.set(0, -0.4, 0.035);
    shoe.castShadow = true;
    knee.add(shoe);

    return { hip, knee, shoe };
  };

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);

  const rig = {
    root,
    bones: {
      hips,
      torso,
      neck,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg
    },
    face: {
      leftEye,
      rightEye,
      leftBrow,
      rightBrow,
      mouth
    },
    setExpression(expr = 'neutral') {
      leftBrow.rotation.z = 0;
      rightBrow.rotation.z = 0;
      leftBrow.position.y = 0.062;
      rightBrow.position.y = 0.062;
      mouth.scale.set(1, 1, 1);

      switch (expr) {
        case 'happy':
          leftBrow.position.y = 0.072;
          rightBrow.position.y = 0.072;
          mouth.scale.set(1.3, 1.4, 1);
          break;
        case 'sad':
        case 'scared':
          leftBrow.rotation.z = 0.25;
          rightBrow.rotation.z = -0.25;
          leftBrow.position.y = 0.07;
          rightBrow.position.y = 0.07;
          mouth.scale.set(0.85, 1.6, 1);
          break;
        case 'angry':
        case 'serious':
          leftBrow.rotation.z = -0.28;
          rightBrow.rotation.z = 0.28;
          leftBrow.position.y = 0.055;
          rightBrow.position.y = 0.055;
          mouth.scale.set(1.1, 0.8, 1);
          break;
        case 'surprised':
          leftBrow.position.y = 0.082;
          rightBrow.position.y = 0.082;
          mouth.scale.set(0.75, 2.5, 1);
          break;
        case 'focused':
          leftBrow.rotation.z = -0.14;
          rightBrow.rotation.z = 0.14;
          mouth.scale.set(0.9, 0.85, 1);
          break;
        default:
          break;
      }
    },
    setBlink(amount = 0) {
      const s = 0.05 + amount * 0.95;
      leftEye.lid.scale.y = s;
      rightEye.lid.scale.y = s;
      leftEye.lid.position.y = 0.024 - amount * 0.024;
      rightEye.lid.position.y = 0.024 - amount * 0.024;
    },
    setMouthOpen(amount = 0) {
      mouth.scale.y = 0.8 + amount * 2.8;
    }
  };

  rig.setExpression(p.defaultExpression || 'neutral');
  root.userData.rig = rig;
  return rig;
}

export async function instantiateCharacter(profile) {
  if (profile.modelType === 'glb' && profile.glbAssetId) {
    try {
      const loaded = await loadGLBFromAssetId(profile.glbAssetId);
      if (loaded) {
        const root = new THREE.Group();
        root.name = `char_${profile.id}`;
        root.userData.characterId = profile.id;
        root.userData.isProcedural = false;

        const model = loaded.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetH = profile.height || 1.65;
        if (size.y > 0.01) {
          const s = targetH / size.y;
          model.scale.setScalar(s);
        }
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        root.add(model);

        const mixer = new THREE.AnimationMixer(model);
        const actions = {};
        loaded.animations.forEach((clip) => {
          actions[clip.name.toLowerCase()] = mixer.clipAction(clip);
        });

        return {
          root,
          isGLB: true,
          mixer,
          actions,
          clips: loaded.animations.map((c) => c.name),
          setExpression: () => {},
          setBlink: () => {},
          setMouthOpen: () => {}
        };
      }
    } catch (err) {
      console.warn('GLB load failed, falling back to procedural rig:', err);
    }
  }
  return buildProceduralCharacter(profile);
}
