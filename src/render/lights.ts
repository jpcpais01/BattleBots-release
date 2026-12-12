import { DirectionalLight, type Object3D, SpotLight, Vector3 } from 'three';
import type { QualitySettings } from './quality';

/**
 * One tight shadow-casting key light. The orthographic shadow frustum is fit to `radius` metres
 * around `center`; call fitShadow() again when the action area moves/changes.
 */
export function createKeyLight(
  q: QualitySettings,
  color: number,
  intensity: number,
  dir: Vector3,
  radius: number,
  height = 14,
): DirectionalLight {
  const light = new DirectionalLight(color, intensity);
  light.castShadow = q.shadowMap > 0;
  light.shadow.mapSize.set(q.shadowMap, q.shadowMap);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.025;
  light.shadow.radius = 2.5;
  fitShadow(light, new Vector3(), dir, radius, height);
  return light;
}

const _d = new Vector3();

export function fitShadow(light: DirectionalLight, center: Vector3, dir: Vector3, radius: number, height = 14): void {
  _d.copy(dir).normalize();
  light.position.copy(center).addScaledVector(_d, height);
  light.target.position.copy(center);
  light.target.updateMatrixWorld();
  const cam = light.shadow.camera;
  cam.left = -radius;
  cam.right = radius;
  cam.top = radius;
  cam.bottom = -radius;
  cam.near = Math.max(0.5, height - radius * 1.6);
  cam.far = height + radius * 1.6;
  cam.updateProjectionMatrix();
}

/** Plain (non-shadowing) directional rim light. */
export function createRimLight(color: number, intensity: number, pos: Vector3, target?: Object3D): DirectionalLight {
  const l = new DirectionalLight(color, intensity);
  l.position.copy(pos);
  if (target) l.target = target;
  return l;
}

/**
 * The overhead key rig of the arena: one hard, shadow-casting spot above the ring (TV prize-fight look). Its cone is fit to the ring
 * so the venue around it stays dark; the falloff is the physical inverse square, `penumbra` softens the edge of the pool.
 * `intensity` is in candela: about E * d^2 for the irradiance E wanted at the ring centre, d metres below the lamp.
 */
export function createKeySpot(
  q: QualitySettings,
  color: number,
  intensity: number,
  pos: Vector3,
  target: Vector3,
  angle: number,
  penumbra: number,
): SpotLight {
  const l = new SpotLight(color, intensity, 0, angle, penumbra, 2);
  l.position.copy(pos);
  l.target.position.copy(target);
  l.castShadow = q.shadowMap > 0;
  l.shadow.mapSize.set(q.shadowMap, q.shadowMap);
  l.shadow.bias = -0.00035;
  l.shadow.normalBias = 0.03;
  l.shadow.radius = 2.5;
  l.shadow.camera.near = Math.max(2, pos.distanceTo(target) - 9);
  l.shadow.camera.far = pos.distanceTo(target) + 14;
  return l;
}

/** A coloured, non-shadowing rim spot aimed at the ring from behind a fighter's shoulder; `reach` (m) is where its light dies out. */
export function createRimSpot(color: number, intensity: number, pos: Vector3, target: Vector3, angle: number, reach: number): SpotLight {
  const l = new SpotLight(color, intensity, reach, angle, 0.9, 2);
  l.position.copy(pos);
  l.target.position.copy(target);
  return l;
}
