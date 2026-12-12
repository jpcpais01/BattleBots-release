import { PerspectiveCamera, Vector3 } from 'three';
import { Animator } from '../anim/animator';
import { MOVES } from '../anim/library';
import { MoveRunner } from '../anim/moves';
import { angleDiff, damp } from '../anim/curves';
import type { GradeConfig } from '../render/post';
import { ArenaScene } from './arena';
import type { GameScene, SceneContext } from './types';

/**
 * Dev-only animation lab (?scene=lab): two animated bots in the arena with scripted control, used to review poses,
 * moves, locomotion and hit reactions frame by frame (`__bb.lab`).
 */
export class AnimLabScene implements GameScene {
  readonly id = 'lab';
  readonly arena: ArenaScene;
  readonly scene;
  readonly camera: PerspectiveCamera;
  readonly grade: GradeConfig;
  readonly tone: 'agx' | 'aces';
  readonly anims: Animator[] = [];
  readonly runners: MoveRunner[] = [new MoveRunner(), new MoveRunner()];
  readonly vel = [new Vector3(), new Vector3()];
  readonly want = [new Vector3(), new Vector3()];
  autoFace = true;
  aimOn = true;
  camPos = new Vector3(0, 1.6, 8);
  camLook = new Vector3(0, 1.2, 0);
  camFov = 34;
  private time = 0;
  private tmp = new Vector3();

  constructor(ctx: SceneContext) {
    this.arena = new ArenaScene(ctx);
    this.scene = this.arena.scene;
    this.camera = this.arena.camera;
    this.grade = this.arena.grade;
    this.tone = this.arena.tone;
    const leads: Array<'L' | 'R'> = ['R', 'L'];
    this.arena.bots.forEach((b, i) => {
      b.externalAnim = true;
      const a = new Animator(b, this.runners[i], leads[i]);
      this.anims.push(a);
      const x = i === 0 ? -1.2 : 1.2;
      a.reset(x, 0, i === 0 ? Math.PI / 2 : -Math.PI / 2);
    });
    this.setCam('side');
  }

  play(i: number, id: string, speed = 1): void {
    const cm = MOVES[id];
    if (!cm) throw new Error('unknown move ' + id);
    this.runners[i].start(cm, speed);
  }

  setCam(name: string): void {
    const c = this.camPos;
    const l = this.camLook;
    const mid = this.tmp.set((this.anims[0].root.x + this.anims[1].root.x) / 2, 0, (this.anims[0].root.z + this.anims[1].root.z) / 2);
    switch (name) {
      case 'side': c.set(mid.x, 2.5, 8.4); l.set(mid.x, 1.05, 0); this.camFov = 32; break;
      case 'close': c.set(mid.x, 2.2, 6.4); l.set(mid.x, 1.1, 0); this.camFov = 32; break;
      case 'a': c.set(this.anims[0].root.x + 0.4, 2.0, 6.0); l.set(this.anims[0].root.x + 0.2, 1.1, 0); this.camFov = 30; break;
      case 'b': c.set(this.anims[1].root.x - 0.4, 2.0, 6.0); l.set(this.anims[1].root.x - 0.2, 1.1, 0); this.camFov = 30; break;
      case 'front': c.set(mid.x + 4.5, 1.7, 3.5); l.set(mid.x, 1.2, 0); this.camFov = 36; break;
      case 'top': c.set(mid.x, 7.5, 2.2); l.set(mid.x, 0, 0); this.camFov = 40; break;
      case 'feet': c.set(mid.x, 0.5, 4.2); l.set(mid.x, 0.3, 0); this.camFov = 30; break;
      default: break;
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = 0; i < 2; i++) {
      const a = this.anims[i];
      const o = this.anims[1 - i];
      const r = this.runners[i];
      const root = a.root;
      // velocity follows the commanded one with acceleration
      const v = this.vel[i];
      const w = this.want[i];
      v.x = damp(v.x, w.x, 9, dt);
      v.z = damp(v.z, w.z, 9, dt);
      const cm = r.cm;
      if (cm) {
        const px = r.rootX(r.prevT), pz = r.rootZ(r.prevT);
        r.advance(dt);
        const dx = r.rootX() - px, dz = r.rootZ() - pz;
        // fighter frame -> world (z toward the opponent)
        const c = Math.cos(root.yaw), s = Math.sin(root.yaw);
        root.x += dx * c + dz * s;
        root.z += -dx * s + dz * c;
        if (r.done && !r.holding) r.stop();
      }
      root.x += v.x * dt;
      root.z += v.z * dt;
      root.vx = v.x;
      root.vz = v.z;
      if (this.autoFace) {
        const want = Math.atan2(o.root.x - root.x, o.root.z - root.z);
        root.yaw += angleDiff(root.yaw, want) * Math.min(1, dt * 9);
      }
      // look + aim at the opponent
      const ob = this.arena.bots[1 - i];
      this.tmp.set(o.root.x, ob.height * 0.82, o.root.z);
      a.look.copy(this.tmp);
      const arm = r.cm?.def.arm;
      const leg = r.cm?.def.leg;
      a.aimValid[0] = a.aimValid[1] = false;
      a.kickValid[0] = a.kickValid[1] = false;
      if (this.aimOn && r.cm?.def.hit) {
        const h = r.cm.def.hit;
        const ty = h.aim[0] === 'head' ? ob.height * 0.84 : h.aim[0] === 'legs' ? ob.height * 0.3 : ob.height * 0.62;
        const dir = this.tmp.set(a.root.x - o.root.x, 0, a.root.z - o.root.z).normalize();
        const tx = o.root.x + dir.x * 0.22;
        const tz = o.root.z + dir.z * 0.22;
        if (arm !== undefined) {
          a.aim[arm].set(tx, ty, tz);
          a.aimValid[arm] = true;
        }
        if (leg !== undefined) {
          a.kickAim[leg].set(tx, ty, tz);
          a.kickValid[leg] = true;
        }
      }
      a.update(dt);
    }
  }

  render(alpha: number, dt: number): void {
    this.arena.tickEnv(dt, 0.3);
    for (const a of this.anims) a.applyRender(alpha);
    this.arena.fitCamera();
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  getState(): Record<string, unknown> {
    return { lab: true, time: +this.time.toFixed(2), moves: Object.keys(MOVES) };
  }

  dispose(): void {
    this.arena.dispose();
  }
}
