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

function createHand(side, matSkin, thick) {
  const wrist = new THREE.Group();

  // Palm
  const palm = new THREE.Mesh(
    new THREE.SphereGeometry(0.036 * thick, 12, 10),
    matSkin
  );
  palm.scale.set(0.95, 1.15, 0.55);
  palm.position.y = -0.035;
  palm.castShadow = true;
  wrist.add(palm);

  // Thumb
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.009 * thick, 0.026, 4, 8),
    matSkin
  );
  thumb.position.set(-side * 0.032 * thick, -0.03, 0.014);
  thumb.rotation.z = side * 0.55;
  thumb.rotation.x = 0.2;
  wrist.add(thumb);

  // Four fingers
  const fingerOffsets = [-0.022, -0.007, 0.008, 0.022];
  const fingerLengths = [0.034, 0.04, 0.037, 0.028];
  fingerOffsets.forEach((fx, idx) => {
    const finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.0068 * thick, fingerLengths[idx], 4, 8),
      matSkin
    );
    finger.position.set(fx * thick, -0.078 - fingerLengths[idx] * 0.3, 0.004);
    finger.rotation.x = 0.14;
    wrist.add(finger);
  });

  return wrist;
}

function createSculptedHair(style, matHair) {
  const hairGroup = new THREE.Group();

  // Smooth fitted cranium cap
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.138, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    matHair
  );
  cap.position.set(0, 0.02, -0.008);
  cap.scale.set(1.0, 1.05, 1.08);
  cap.castShadow = true;
  hairGroup.add(cap);

  // Back hair volume
  const back = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 18, 14),
    matHair
  );
  back.position.set(0, -0.01, -0.045);
  back.scale.set(0.96, 1.05, 0.85);
  back.castShadow = true;
  hairGroup.add(back);

  if (style === 'bob') {
    [-1, 1].forEach((side) => {
      const sideLock = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.048, 0.14, 6, 12),
        matHair
      );
      sideLock.position.set(side * 0.118, -0.035, -0.005);
      sideLock.rotation.z = side * 0.12;
      sideLock.castShadow = true;
      hairGroup.add(sideLock);
    });
    // Smooth swept fringe
    const fringe = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 0.13, 6, 12),
      matHair
    );
    fringe.position.set(0.01, 0.095, 0.105);
    fringe.rotation.z = Math.PI / 2 - 0.15;
    fringe.rotation.y = 0.15;
    hairGroup.add(fringe);
  } else if (style === 'curly') {
    const curlCoords = [
      [-0.08, 0.12, 0.06], [0, 0.14, 0.05], [0.08, 0.12, 0.06],
      [-0.11, 0.07, 0.01], [0.11, 0.07, 0.01], [-0.05, 0.11, 0.10], [0.05, 0.11, 0.10]
    ];
    curlCoords.forEach(([x, y, z], i) => {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.045 + (i % 2) * 0.01, 12, 10), matHair);
      curl.position.set(x, y, z);
      curl.castShadow = true;
      hairGroup.add(curl);
    });
  } else if (style === 'messy') {
    for (let i = 0; i < 6; i++) {
      const strand = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.028, 0.075, 5, 10),
        matHair
      );
      const angle = -0.6 + i * 0.24;
      strand.position.set(Math.sin(angle) * 0.09, 0.115, 0.065 + Math.cos(angle) * 0.03);
      strand.rotation.z = -angle * 0.8;
      strand.rotation.x = 0.65;
      strand.castShadow = true;
      hairGroup.add(strand);
    }
  } else {
    // Neat short crop
    const topSweep = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04, 0.11, 6, 12),
      matHair
    );
    topSweep.position.set(0.02, 0.12, 0.065);
    topSweep.rotation.z = Math.PI / 2 - 0.1;
    hairGroup.add(topSweep);
  }

  return hairGroup;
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
  root.userData.isProcedural = false; // Upgraded stylized human-proportioned rig

  const scaleFactor = (p.height || 1.65) / 1.68;
  root.scale.setScalar(scaleFactor);

  // Stylized PBR materials (no flat plastic)
  const matSkin = new THREE.MeshPhysicalMaterial({
    color: pal.skin,
    roughness: 0.52,
    metalness: 0.02,
    clearcoat: 0.08,
    clearcoatRoughness: 0.6
  });
  const matHair = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.68, metalness: 0.06 });
  const matJacket = new THREE.MeshStandardMaterial({ color: pal.jacket, roughness: 0.58, metalness: 0.08 });
  const matShirt = new THREE.MeshStandardMaterial({ color: pal.shirt, roughness: 0.72 });
  const matPants = new THREE.MeshStandardMaterial({ color: pal.pants, roughness: 0.74 });
  const matShoes = new THREE.MeshStandardMaterial({ color: pal.shoes, roughness: 0.45, metalness: 0.12 });
  const matSole = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 });
  const matAccent = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.35,
    metalness: 0.25,
    emissive: pal.accent,
    emissiveIntensity: 0.14
  });

  // Hips / Pelvis
  const hips = new THREE.Group();
  hips.position.y = 0.88;
  root.add(hips);

  const pelvis = new THREE.Mesh(
    new THREE.SphereGeometry(0.165 * prop.shoulderWidth, 18, 14),
    matPants
  );
  pelvis.scale.set(1.05, 0.72, 0.76);
  pelvis.castShadow = true;
  hips.add(pelvis);

  // Belt
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155 * prop.shoulderWidth, 0.158 * prop.shoulderWidth, 0.045, 20),
    new THREE.MeshStandardMaterial({ color: '#1e1b18', roughness: 0.4, metalness: 0.3 })
  );
  belt.scale.set(1.02, 1, 0.72);
  belt.position.y = 0.065;
  hips.add(belt);

  // Spine & Chest (Smooth Lathe Torso)
  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);

  const torso = new THREE.Group();
  spine.add(torso);

  const chestH = 0.44 * prop.torsoLength;
  const torsoPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.14 * prop.shoulderWidth, 0.02),
    new THREE.Vector2(0.13 * prop.shoulderWidth, chestH * 0.32),
    new THREE.Vector2(0.175 * prop.shoulderWidth, chestH * 0.75),
    new THREE.Vector2(0.165 * prop.shoulderWidth, chestH * 0.94),
    new THREE.Vector2(0.065, chestH),
    new THREE.Vector2(0.01, chestH)
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 24);
  const chest = new THREE.Mesh(torsoGeo, matJacket);
  chest.scale.set(1.05, 1, 0.68);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Inner shirt & jacket lapels
  const shirtPanel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.075, chestH * 0.85, 14),
    matShirt
  );
  shirtPanel.scale.set(1.0, 1, 0.45);
  shirtPanel.position.set(0, chestH * 0.52, 0.088);
  torso.add(shirtPanel);

  // Collar
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.082, 0.022, 10, 20),
    matAccent
  );
  collar.rotation.x = Math.PI / 2 + 0.15;
  collar.position.set(0, chestH - 0.01, 0.01);
  torso.add(collar);

  // Neck & Sculpted Head
  const neck = new THREE.Group();
  neck.position.y = chestH;
  torso.add(neck);

  const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.054, 0.11, 16),
    matSkin
  );
  neckMesh.position.y = 0.045;
  neckMesh.castShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.175 * prop.headScale;
  head.scale.setScalar(prop.headScale);
  neck.add(head);

  // Cranium + Jaw (smooth stylized head)
  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 24, 20),
    matSkin
  );
  cranium.scale.set(0.95, 1.08, 1.02);
  cranium.position.y = 0.02;
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 18, 14),
    matSkin
  );
  jaw.scale.set(0.92, 0.9, 0.96);
  jaw.position.set(0, -0.055, 0.022);
  jaw.castShadow = true;
  head.add(jaw);

  // Ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 12, 10),
      matSkin
    );
    ear.scale.set(0.45, 1.15, 0.75);
    ear.position.set(side * 0.125, -0.005, -0.01);
    head.add(ear);
  });

  // Sculpted Nose
  const noseBridge = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.014, 0.032, 5, 10),
    matSkin
  );
  noseBridge.position.set(0, -0.012, 0.126);
  noseBridge.rotation.x = -0.28;
  head.add(noseBridge);

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), matSkin);
  noseTip.position.set(0, -0.028, 0.134);
  head.add(noseTip);

  // Detailed Expressive Eyes (sclera + iris + pupil + catchlight + eyelid)
  const scleraMat = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.15, clearcoat: 0.8 });
  const irisMat = new THREE.MeshStandardMaterial({ color: pal.accent || '#3b82f6', roughness: 0.3 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#090d16' });
  const catchMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const createEye = (x) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(x, 0.016, 0.106);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 14), scleraMat);
    sclera.scale.set(1.05, 0.95, 0.7);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 16), irisMat);
    iris.position.z = 0.0175;
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0065, 14), pupilMat);
    pupil.position.z = 0.0182;
    eyeGroup.add(pupil);

    const catchlight = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 8), catchMat);
    catchlight.position.set(0.004, 0.004, 0.0186);
    eyeGroup.add(catchlight);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0255, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      matSkin
    );
    lid.scale.set(1.06, 0.98, 0.74);
    lid.rotation.x = -Math.PI * 0.48;
    eyeGroup.add(lid);

    return { eyeGroup, iris, pupil, lid };
  };

  const leftEye = createEye(-0.044);
  const rightEye = createEye(0.044);
  head.add(leftEye.eyeGroup, rightEye.eyeGroup);

  // Sculpted Eyebrows
  const browMat = new THREE.MeshStandardMaterial({ color: pal.hair, roughness: 0.7 });
  const leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.036, 4, 8), browMat);
  leftBrow.rotation.z = Math.PI / 2;
  leftBrow.position.set(-0.044, 0.048, 0.118);

  const rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.036, 4, 8), browMat);
  rightBrow.rotation.z = Math.PI / 2;
  rightBrow.position.set(0.044, 0.048, 0.118);
  head.add(leftBrow, rightBrow);

  // Sculpted Mouth & Lips
  const lipMat = new THREE.MeshStandardMaterial({ color: '#a8575c', roughness: 0.45 });
  const mouthCavity = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 12, 10),
    new THREE.MeshBasicMaterial({ color: '#2b0910' })
  );
  mouthCavity.scale.set(1.2, 0.25, 0.5);
  mouthCavity.position.set(0, -0.068, 0.112);
  head.add(mouthCavity);

  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.036, 4, 8), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, -0.062, 0.118);
  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.032, 4, 8), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.074, 0.116);
  head.add(upperLip, lowerLip);

  // Detailed Hair
  head.add(createSculptedHair(p.hairStyle || 'messy', matHair));

  // Smooth Articulated Arms + Hands with Fingers
  const thick = prop.limbThickness;
  const createArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (0.185 * prop.shoulderWidth + 0.02), chestH - 0.055, 0);
    torso.add(shoulder);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.052 * thick, 14, 12), matJacket);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.044 * thick, 0.19, 6, 12),
      matJacket
    );
    upperArm.position.y = -0.12;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.245;
    shoulder.add(elbow);

    const foreArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036 * thick, 0.18, 6, 12),
      matSkin
    );
    foreArm.position.y = -0.11;
    foreArm.castShadow = true;
    elbow.add(foreArm);

    const wrist = createHand(side, matSkin, thick);
    wrist.position.y = -0.22;
    elbow.add(wrist);

    return { shoulder, elbow, wrist };
  };

  const leftArm = createArm(-1);
  const rightArm = createArm(1);

  // Smooth Articulated Legs + Sculpted Sneakers
  const createLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095 * prop.shoulderWidth, -0.04, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.062 * thick, 0.28, 6, 14),
      matPants
    );
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.39;
    hip.add(knee);

    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.051 * thick, 0.27, 6, 14),
      matPants
    );
    shin.position.y = -0.185;
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.y = -0.38;
    knee.add(ankle);

    const shoeUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.048 * thick, 0.11, 6, 12),
      matShoes
    );
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.position.set(0, -0.025, 0.045);
    shoeUpper.castShadow = true;
    ankle.add(shoeUpper);

    const shoeSole = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.051 * thick, 0.115, 6, 12),
      matSole
    );
    shoeSole.rotation.x = Math.PI / 2;
    shoeSole.scale.set(1, 1, 0.45);
    shoeSole.position.set(0, -0.052, 0.045);
    ankle.add(shoeSole);

    return { hip, knee, ankle };
  };

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);

  const rig = {
    root,
    bones: {
      hips,
      spine,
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
      mouthCavity,
      upperLip,
      lowerLip
    },
    setExpression(expr = 'neutral') {
      leftBrow.rotation.z = Math.PI / 2;
      rightBrow.rotation.z = Math.PI / 2;
      leftBrow.position.y = 0.048;
      rightBrow.position.y = 0.048;
      upperLip.scale.set(1, 1, 1);
      lowerLip.position.y = -0.074;

      switch (expr) {
        case 'happy':
          leftBrow.position.y = 0.056;
          rightBrow.position.y = 0.056;
          upperLip.scale.set(1, 1.25, 1);
          break;
        case 'sad':
        case 'scared':
          leftBrow.rotation.z = Math.PI / 2 + 0.25;
          rightBrow.rotation.z = Math.PI / 2 - 0.25;
          leftBrow.position.y = 0.054;
          rightBrow.position.y = 0.054;
          break;
        case 'angry':
        case 'serious':
          leftBrow.rotation.z = Math.PI / 2 - 0.28;
          rightBrow.rotation.z = Math.PI / 2 + 0.28;
          leftBrow.position.y = 0.042;
          rightBrow.position.y = 0.042;
          break;
        case 'surprised':
          leftBrow.position.y = 0.064;
          rightBrow.position.y = 0.064;
          lowerLip.position.y = -0.084;
          break;
        case 'focused':
          leftBrow.rotation.z = Math.PI / 2 - 0.14;
          rightBrow.rotation.z = Math.PI / 2 + 0.14;
          break;
        default:
          break;
      }
    },
    setBlink(amount = 0) {
      const rot = -Math.PI * 0.48 + amount * (Math.PI * 0.48);
      leftEye.lid.rotation.x = rot;
      rightEye.lid.rotation.x = rot;
    },
    setMouthOpen(amount = 0) {
      mouthCavity.scale.y = 0.2 + amount * 0.85;
      lowerLip.position.y = -0.074 - amount * 0.014;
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
          model.scale.setScalar(targetH / size.y);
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
      console.warn('GLB load failed, falling back to stylized rig:', err);
    }
  }
  return buildProceduralCharacter(profile);
}
