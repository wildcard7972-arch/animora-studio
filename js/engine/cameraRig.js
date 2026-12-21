import { lerp } from '../core/utils.js';

export const CAMERA_SHOT_TYPES = [
  'wide',
  'medium',
  'close-up',
  'extreme-close-up',
  'over-the-shoulder',
  'low-angle',
  'high-angle'
];

export const CAMERA_MOVEMENTS = [
  'static',
  'dolly-in',
  'dolly-out',
  'pan-left',
  'pan-right',
  'tilt-up',
  'tilt-down',
  'tracking',
  'orbit',
  'handheld-shake'
];

export function getCameraFraming(shotType = 'medium', targetPos = { x: 0, y: 1.25, z: 0 }) {
  const tx = targetPos.x || 0;
  const ty = targetPos.y ?? 1.25;
  const tz = targetPos.z || 0;

  switch (shotType) {
    case 'wide':
      return { pos: [tx, ty + 1.4, tz + 7.5], target: [tx, ty - 0.1, tz], fov: 50 };
    case 'close-up':
      return { pos: [tx + 0.15, ty + 0.22, tz + 1.6], target: [tx, ty + 0.2, tz], fov: 38 };
    case 'extreme-close-up':
      return { pos: [tx, ty + 0.24, tz + 0.95], target: [tx, ty + 0.24, tz], fov: 32 };
    case 'over-the-shoulder':
      return { pos: [tx - 0.95, ty + 0.35, tz + 2.1], target: [tx + 0.5, ty + 0.15, tz - 1.2], fov: 42 };
    case 'low-angle':
      return { pos: [tx + 0.4, 0.45, tz + 3.4], target: [tx, ty + 0.25, tz], fov: 48 };
    case 'high-angle':
      return { pos: [tx, ty + 3.4, tz + 4.2], target: [tx, ty - 0.2, tz], fov: 46 };
    case 'medium':
    default:
      return { pos: [tx + 0.3, ty + 0.25, tz + 3.4], target: [tx, ty + 0.05, tz], fov: 44 };
  }
}

export function applyCameraShot(camera, controls, shot, progress = 0, time = 0) {
  if (!shot) return;
  const targetCharPos = shot.cameraTargetPos || { x: 0, y: 1.25, z: 0 };
  const base = getCameraFraming(shot.cameraAngle || 'medium', targetCharPos);

  let px = base.pos[0];
  let py = base.pos[1];
  let pz = base.pos[2];
  let tx = base.target[0];
  let ty = base.target[1];
  let tz = base.target[2];

  const p = Math.max(0, Math.min(1, progress));
  const smooth = p * p * (3 - 2 * p);
  const move = shot.cameraMovement || 'static';

  switch (move) {
    case 'dolly-in':
      pz = lerp(pz + 1.4, pz - 0.9, smooth);
      break;
    case 'dolly-out':
      pz = lerp(pz - 0.8, pz + 1.8, smooth);
      break;
    case 'pan-left':
      tx = lerp(tx + 1.2, tx - 1.2, smooth);
      break;
    case 'pan-right':
      tx = lerp(tx - 1.2, tx + 1.2, smooth);
      break;
    case 'tilt-up':
      ty = lerp(ty - 0.6, ty + 0.8, smooth);
      break;
    case 'tilt-down':
      ty = lerp(ty + 0.8, ty - 0.6, smooth);
      break;
    case 'tracking':
      px = lerp(px - 1.8, px + 1.8, smooth);
      tx = lerp(tx - 1.5, tx + 1.5, smooth);
      break;
    case 'orbit': {
      const angle = (smooth - 0.5) * 1.1;
      const dist = Math.hypot(px - tx, pz - tz);
      px = tx + Math.sin(angle) * dist;
      pz = tz + Math.cos(angle) * dist;
      break;
    }
    case 'handheld-shake':
      px += Math.sin(time * 9.3) * 0.04;
      py += Math.cos(time * 11.7) * 0.035;
      break;
    default:
      break;
  }

  if (shot.cameraShake) {
    const amp = Number(shot.cameraShake) * 0.06;
    px += Math.sin(time * 17) * amp;
    py += Math.cos(time * 21) * amp;
  }

  camera.fov = shot.fov || base.fov;
  camera.updateProjectionMatrix();
  camera.position.set(px, py, pz);
  if (controls) {
    controls.target.set(tx, ty, tz);
    controls.update();
  } else {
    camera.lookAt(tx, ty, tz);
  }
}
