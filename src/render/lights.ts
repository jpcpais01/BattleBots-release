import { DirectionalLight, type Object3D, Vector3 } from 'three';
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
