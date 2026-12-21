import { lerp } from '../core/utils.js';

export const ANIMATION_PRESETS = [
  'idle',
  'walk',
  'run',
  'talk',
  'sit',
  'stand',
  'turn',
  'look-around',
  'jump',
  'flashlight-aim',
  'wave'
];

export const EXPRESSION_PRESETS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'scared',
  'focused',
  'serious'
];

export class AnimationEngine {
  constructor() {
    this.speed = 1.0;
    this.activeTrack = new Map();
  }

  setSpeed(speed) {
    this.speed = Math.max(0.1, Math.min(3.0, Number(speed) || 1.0));
  }

  updateCharacter(rigObj, time, dt, options = {}) {
    if (!rigObj) return;
    const t = time * this.speed;
    const anim = options.animation || 'idle';
    const expr = options.expression || 'neutral';
    const isSpeaking = Boolean(options.isSpeaking);
    const customPose = options.pose || null;

    if (rigObj.isGLB && rigObj.mixer) {
      const desired = anim.toLowerCase();
      const action =
        rigObj.actions[desired] ||
        Object.values(rigObj.actions)[0] ||
        null;
      if (action) {
        if (this.activeTrack.get(rigObj) !== action) {
          Object.values(rigObj.actions).forEach((a) => {
            if (a !== action) a.fadeOut(0.25);
          });
          action.reset().fadeIn(0.25).play();
          this.activeTrack.set(rigObj, action);
        }
        rigObj.mixer.update(dt * this.speed);
      }
      return;
    }

    const b = rigObj.bones;
    if (!b) return;

    // Reset base transforms smoothly
    const k = Math.min(1, dt * 10 || 1);
    b.hips.position.y = lerp(b.hips.position.y, 0.88, k);
    b.hips.rotation.y = lerp(b.hips.rotation.y, 0, k);
    b.torso.rotation.x = lerp(b.torso.rotation.x, 0, k);
    b.torso.rotation.y = lerp(b.torso.rotation.y, 0, k);
    b.torso.rotation.z = lerp(b.torso.rotation.z, 0, k);
    b.head.rotation.x = lerp(b.head.rotation.x, 0, k);
    b.head.rotation.y = lerp(b.head.rotation.y, 0, k);

    let lArmX = 0, rArmX = 0, lArmZ = 0.08, rArmZ = -0.08;
    let lElbowX = -0.15, rElbowX = -0.15;
    let lLegX = 0, rLegX = 0, lKneeX = 0, rKneeX = 0;

    switch (anim) {
      case 'idle': {
        const breath = Math.sin(t * 2.2) * 0.025;
        b.torso.rotation.x = breath;
        lArmZ = 0.08 + Math.sin(t * 1.5) * 0.02;
        rArmZ = -0.08 - Math.sin(t * 1.5) * 0.02;
        b.head.rotation.y = Math.sin(t * 0.7) * 0.08;
        break;
      }
      case 'walk': {
        const w = t * 6.0;
        const swing = Math.sin(w) * 0.55;
        lLegX = swing;
        rLegX = -swing;
        lKneeX = Math.max(0, -Math.cos(w) * 0.5);
        rKneeX = Math.max(0, Math.cos(w) * 0.5);
        lArmX = -swing * 0.7;
        rArmX = swing * 0.7;
        b.hips.position.y = 0.88 + Math.abs(Math.sin(w)) * 0.04;
        b.torso.rotation.y = Math.sin(w) * 0.08;
        break;
      }
      case 'run': {
        const r = t * 10.5;
        const swing = Math.sin(r) * 0.95;
        lLegX = swing;
        rLegX = -swing;
        lKneeX = Math.max(0, -Math.cos(r) * 0.95);
        rKneeX = Math.max(0, Math.cos(r) * 0.95);
        lArmX = -swing * 0.9;
        rArmX = swing * 0.9;
        lElbowX = -1.1;
        rElbowX = -1.1;
        b.torso.rotation.x = 0.22;
        b.hips.position.y = 0.86 + Math.abs(Math.sin(r)) * 0.09;
        break;
      }
      case 'talk': {
        b.torso.rotation.x = Math.sin(t * 3) * 0.04;
        b.head.rotation.x = Math.sin(t * 4.5) * 0.06;
        b.head.rotation.y = Math.sin(t * 2.1) * 0.14;
        rArmX = -0.65 + Math.sin(t * 5.2) * 0.25;
        rElbowX = -0.85 + Math.cos(t * 4.1) * 0.2;
        lArmX = -0.35 + Math.cos(t * 3.8) * 0.15;
        lElbowX = -0.65;
        break;
      }
      case 'sit': {
        b.hips.position.y = 0.52;
        lLegX = -1.45;
        rLegX = -1.45;
        lKneeX = 1.45;
        rKneeX = 1.45;
        lArmX = -0.35;
        rArmX = -0.35;
        lElbowX = -0.6;
        rElbowX = -0.6;
        b.head.rotation.y = Math.sin(t * 0.9) * 0.1;
        break;
      }
      case 'stand': {
        b.hips.position.y = 0.88;
        break;
      }
      case 'turn': {
        b.hips.rotation.y = Math.sin(t * 1.4) * 1.2;
        b.head.rotation.y = Math.sin(t * 1.4) * 0.35;
        break;
      }
      case 'look-around': {
        b.head.rotation.y = Math.sin(t * 1.8) * 0.55;
        b.head.rotation.x = Math.sin(t * 1.1) * 0.12;
        b.torso.rotation.y = Math.sin(t * 1.8) * 0.18;
        break;
      }
      case 'jump': {
        const j = Math.abs(Math.sin(t * 3.2));
        b.hips.position.y = 0.88 + j * 0.55;
        lArmX = -j * 1.6;
        rArmX = -j * 1.6;
        lKneeX = j * 0.5;
        rKneeX = j * 0.5;
        break;
      }
      case 'flashlight-aim': {
        rArmX = -1.25 + Math.sin(t * 1.2) * 0.08;
        rArmZ = -0.15;
        rElbowX = -0.25;
        b.head.rotation.y = Math.sin(t * 1.2) * 0.12;
        break;
      }
      case 'wave': {
        rArmX = -2.4;
        rArmZ = -0.45 + Math.sin(t * 7.5) * 0.32;
        rElbowX = -0.4;
        break;
      }
      default:
        break;
    }

    if (customPose) {
      if (customPose.armRightX !== undefined) rArmX = customPose.armRightX;
      if (customPose.armRightZ !== undefined) rArmZ = customPose.armRightZ;
      if (customPose.armLeftX !== undefined) lArmX = customPose.armLeftX;
      if (customPose.headX !== undefined) b.head.rotation.x = customPose.headX;
      if (customPose.headY !== undefined) b.head.rotation.y = customPose.headY;
    }

    b.leftArm.shoulder.rotation.x = lerp(b.leftArm.shoulder.rotation.x, lArmX, k);
    b.rightArm.shoulder.rotation.x = lerp(b.rightArm.shoulder.rotation.x, rArmX, k);
    b.leftArm.shoulder.rotation.z = lerp(b.leftArm.shoulder.rotation.z, lArmZ, k);
    b.rightArm.shoulder.rotation.z = lerp(b.rightArm.shoulder.rotation.z, rArmZ, k);
    b.leftArm.elbow.rotation.x = lerp(b.leftArm.elbow.rotation.x, lElbowX, k);
    b.rightArm.elbow.rotation.x = lerp(b.rightArm.elbow.rotation.x, rElbowX, k);

    b.leftLeg.hip.rotation.x = lerp(b.leftLeg.hip.rotation.x, lLegX, k);
    b.rightLeg.hip.rotation.x = lerp(b.rightLeg.hip.rotation.x, rLegX, k);
    b.leftLeg.knee.rotation.x = lerp(b.leftLeg.knee.rotation.x, lKneeX, k);
    b.rightLeg.knee.rotation.x = lerp(b.rightLeg.knee.rotation.x, rKneeX, k);

    // Facial expressions + automatic eye blink + lip sync
    rigObj.setExpression(expr);

    const blinkCycle = time % 3.6;
    const blinkAmt = blinkCycle > 3.45 ? Math.sin(((blinkCycle - 3.45) / 0.15) * Math.PI) : 0;
    rigObj.setBlink(blinkAmt);

    if (isSpeaking || anim === 'talk') {
      const talkAmt = Math.max(0, Math.sin(time * 14) * 0.5 + Math.cos(time * 23) * 0.35 + 0.25);
      rigObj.setMouthOpen(talkAmt);
    } else {
      rigObj.setMouthOpen(0);
    }
  }
}
