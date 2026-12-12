import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { clamp, ease, E, lerp, smoothstep } from '../anim/curves';
import { MOVES } from '../anim/library';
import type { Fighter } from '../combat/fighter';
import { sfx } from '../combat/sfxEvents';
import { slotOf, type PartKey } from '../combat/types';
import type { FightScene } from './fight';

const CAPTIONS = [
  'Relax. They’re always fine.',
  'It’s just a flesh wound. (They have no flesh.)',
  'Nothing a little duct tape can’t fix.',
  'Insured by Big Wrench & Sons.',
  'Warranty void. Spirit intact.',
  'Have you tried turning them off and on again?',
];
// the signature gag is the peace sign (weighted 3:1:1:1); every gesture is framed by the same close-up
const GESTURES = ['Peace', 'Peace', 'Peace', 'Thumb', 'Wave', 'Guns'] as const;
/** stage time (s) of the gesture / close-up cut, and how long the close-up holds */
const GESTURE_T = 3.5;
/** the gag close-up: the camera cuts in this long after the hand starts rising, and holds until CLOSEUP_HOLD after the start */
const CLOSE_CUT_DELAY = 0.4;
const CLOSEUP_HOLD = 2.1;
const HAND_SCALE = 2.1;
const GLOW = (r: number, g: number, b: number): MeshBasicMaterial => new MeshBasicMaterial({ color: new Color(r, g, b), toneMapped: false });

const _v = new Vector3();
const _w = new Vector3();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _m = new Matrix4();
const _m1 = new Vector3();
const _box = new Box3();
const UP = new Vector3(0, 1, 0);
const _f = new Vector3();
const _ti = new Vector3();
const _tm = new Vector3();
const _a2 = new Vector3();
const _n = new Vector3();
const _c = new Vector3();

function radialTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function signTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#04141a';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#2ee8ff';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 112);
  g.fillStyle = '#9ff6ff';
  g.font = '800 62px Oxanium, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

interface PartSlot {
  f: Fighter;
  part: PartKey;
  holder: Group;
  from: Vector3;
  fromQ: Quaternion;
  slotLocal: Vector3;
  targetQ: Quaternion;
}

/**
 * Stretcher exit (DESIGN 8.3, the signature gag): a sleek hover stretcher with glowing pads and two drone medics glides in,
 * lifts the loser (with all its damage, the missing parts laid alongside), then floats off toward a glowing REPAIR BAY
 * door while the loser's remaining hand pops up into a peace sign / thumbs-up / wave / finger-guns, with a gag caption.
 */
export class StretcherStage {
  done = false;
  /** dev / tests: pin the gesture instead of the weighted random pick */
  forceGesture: (typeof GESTURES)[number] | null = null;
  readonly group = new Group();
  private readonly stretcher = new Group();
  private readonly drones: Group[] = [];
  private readonly door = new Group();
  private readonly doorPanel: Mesh;
  private readonly flames: Mesh[] = [];
  private readonly glows: Mesh[] = [];
  private readonly rotors: Mesh[] = [];
  private readonly beam: Mesh;
  private readonly disposables: Array<BufferGeometry | Material | CanvasTexture> = [];
  private loser: Fighter | null = null;
  private winner: Fighter | null = null;
  private slots: PartSlot[] = [];
  private t = 0;
  private attached = false;
  private bodyOffset = new Vector3();
  private slabTop = 0.2;
  private doorSide = 1;
  private doorPos = new Vector3();
  private start = new Vector3();
  private hover = new Vector3();
  private p0 = new Vector3();
  private headDir = new Vector3(0, 0, 1);
  private bodyYaw = 0;
  private rollFix = false;
  private gestureDone = false;
  /** seconds since the close-up cut (-1 = not in the close-up) */
  private closeT = -1;
  private gHand: Object3D | null = null;
  private winkT = -1;
  private caption = '';
  private bodyCenter = new Vector3();
  private bodyMinY = 0;
  private headPart: PartSlot | null = null;
  private blinkBase = 0;
  private heading = 0;
  private fadeT = 0;
  private lastBlink = 0;
  private measured = false;
  private restOffset = 0;
  private bodyFix = new Vector3();
  private bodyFixApplied = new Vector3();
  private bodyBase = new Vector3();

  constructor(private host: FightScene) {
    const scene = host.scene;
    const slabMat = new MeshStandardMaterial({ color: 0x252c3a, metalness: 0.75, roughness: 0.34 });
    const trimMat = new MeshStandardMaterial({ color: 0xdfe6ef, metalness: 0.4, roughness: 0.3 });
    const glowA = GLOW(0.15, 0.95, 2.4);
    const glowB = GLOW(0.4, 1.4, 2.8);
    this.disposables.push(slabMat, trimMat, glowA, glowB);
    const box = (w: number, h: number, d: number, m: Material, x = 0, y = 0, z = 0, parent: Object3D = this.stretcher): Mesh => {
      const g = new BoxGeometry(w, h, d);
      this.disposables.push(g);
      const mesh = new Mesh(g, m);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    // sleek rounded hull: bevelled slab, glowing under-rim, padded mattress, pillow, medical plus
    const rr = (w: number, l: number, r: number): Shape => {
      const sh = new Shape();
      const x = -w / 2;
      const y = -l / 2;
      sh.moveTo(x + r, y);
      sh.lineTo(x + w - r, y);
      sh.quadraticCurveTo(x + w, y, x + w, y + r);
      sh.lineTo(x + w, y + l - r * 2.2);
      sh.quadraticCurveTo(x + w, y + l, x + w / 2, y + l + 0.28);
      sh.quadraticCurveTo(x, y + l, x, y + l - r * 2.2);
      sh.lineTo(x, y + r);
      sh.quadraticCurveTo(x, y, x + r, y);
      return sh;
    };
    const hullG = new ExtrudeGeometry(rr(1.95, 3.0, 0.4), { depth: 0.07, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 10 });
    hullG.rotateX(-Math.PI / 2);
    this.disposables.push(hullG);
    const hull = new Mesh(hullG, trimMat);
    hull.position.set(0, 0.02, 0);
    this.stretcher.add(hull);
    const rimG = new ExtrudeGeometry(rr(2.01, 3.06, 0.43), { depth: 0.02, bevelEnabled: false, curveSegments: 10 });
    rimG.rotateX(-Math.PI / 2);
    this.disposables.push(rimG);
    const rim = new Mesh(rimG, glowA);
    rim.position.set(0, 0.0, 0);
    this.stretcher.add(rim);
    const padG = new ExtrudeGeometry(rr(1.5, 2.5, 0.36), { depth: 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 8 });
    padG.rotateX(-Math.PI / 2);
    this.disposables.push(padG);
    const matt = new Mesh(padG, slabMat);
    matt.position.set(0, 0.125, -0.1);
    this.stretcher.add(matt);
    box(1.0, 0.1, 0.4, trimMat, 0, 0.2, 1.15);
    box(0.5, 0.012, 0.12, glowB, 0.0, 0.22, -1.34);
    box(0.12, 0.012, 0.5, glowB, 0.0, 0.22, -1.34);
    // hover pads (underside) and floor glow pools
    const tex = radialTexture();
    this.disposables.push(tex);
    const padPos: Array<[number, number]> = [[0.74, 1.15], [-0.74, 1.15], [0.74, -1.15], [-0.74, -1.15]];
    const padCyl = new CylinderGeometry(0.24, 0.28, 0.07, 18);
    this.disposables.push(padCyl);
    // the four hover pads are one instanced draw
    const pads = new InstancedMesh(padCyl, glowB, padPos.length);
    padPos.forEach(([x, z], i) => pads.setMatrixAt(i, _m.makeTranslation(x, -0.03, z)));
    this.stretcher.add(pads);
    // one soft pool of light under the whole stretcher (the four per-pad pools were four draws)
    const gg = new PlaneGeometry(3.0, 4.2);
    this.disposables.push(gg);
    const gm = new MeshBasicMaterial({ map: tex, color: new Color(0.2, 0.9, 2.2), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    this.disposables.push(gm);
    const glow = new Mesh(gg, gm);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, -0.5, 0);
    this.stretcher.add(glow);
    this.glows.push(glow);
    // thrusters at the foot end
    for (const x of [0.5, -0.5]) {
      const tg = new CylinderGeometry(0.1, 0.13, 0.28, 12);
      this.disposables.push(tg);
      const th = new Mesh(tg, trimMat);
      th.rotation.x = Math.PI / 2;
      th.position.set(x, 0.07, -1.72);
      this.stretcher.add(th);
      const fg = new CylinderGeometry(0.0, 0.09, 0.5, 10);
      this.disposables.push(fg);
      const fm = new MeshBasicMaterial({ color: new Color(0.5, 1.4, 2.6), transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
      this.disposables.push(fm);
      const fl = new Mesh(fg, fm);
      fl.rotation.x = -Math.PI / 2;
      fl.position.set(x, 0.07, -2.1);
      this.stretcher.add(fl);
      this.flames.push(fl);
    }
    // beam (tractor) used during the lift
    const bg = new CylinderGeometry(0.9, 0.9, 1, 20, 1, true);
    this.disposables.push(bg);
    const bm = new MeshBasicMaterial({ color: new Color(0.15, 0.6, 1.4), transparent: true, opacity: 0.0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    this.disposables.push(bm);
    this.beam = new Mesh(bg, bm);
    this.beam.position.y = 0.5;
    this.group.add(this.beam);

    // drone medics
    for (let i = 0; i < 2; i++) {
      const d = new Group();
      const bodyG = new SphereGeometry(0.2, 18, 14);
      const bodyM = new MeshStandardMaterial({ color: 0xeef2f7, metalness: 0.25, roughness: 0.28 });
      this.disposables.push(bodyG, bodyM);
      d.add(new Mesh(bodyG, bodyM));
      const eyeG = new CylinderGeometry(0.075, 0.075, 0.05, 14);
      this.disposables.push(eyeG);
      const eye = new Mesh(eyeG, GLOW(0.4, 1.6, 2.8));
      eye.rotation.x = Math.PI / 2;
      eye.position.set(0, 0.03, 0.185);
      d.add(eye);
      // medical cross: one extruded plus-shape (one draw call), tilted towards the lens
      const crossM = GLOW(2.6, 0.25, 0.4);
      const cs = new Shape();
      const a = 0.075;
      const t = 0.0225;
      cs.moveTo(-t, -a).lineTo(t, -a).lineTo(t, -t).lineTo(a, -t).lineTo(a, t).lineTo(t, t).lineTo(t, a).lineTo(-t, a).lineTo(-t, t).lineTo(-a, t).lineTo(-a, -t).lineTo(-t, -t).closePath();
      const cg = new ExtrudeGeometry(cs, { depth: 0.02, bevelEnabled: false });
      this.disposables.push(crossM, cg);
      const cross = new Mesh(cg, crossM);
      cross.position.set(0, 0.11, 0.175);
      cross.rotation.x = -0.5;
      d.add(cross);
      for (const sx of [-1, 1]) {
        // rotor blade (the guard ring is gone: one draw call less per rotor, nobody sees it at this distance)
        const rg = new BoxGeometry(0.32, 0.012, 0.045);
        this.disposables.push(rg);
        const rotor = new Mesh(rg, slabMat);
        rotor.position.set(sx * 0.27, 0.12, 0);
        d.add(rotor);
        this.rotors.push(rotor);
      }
      this.drones.push(d);
      this.group.add(d);
    }
    // REPAIR BAY door (freestanding gate at the ring edge)
    const frameM = new MeshStandardMaterial({ color: 0x1c222c, metalness: 0.8, roughness: 0.4 });
    this.disposables.push(frameM);
    const dbox = (w: number, h: number, d: number, m: Material, x: number, y: number, z: number): void => {
      const g = new BoxGeometry(w, h, d);
      this.disposables.push(g);
      const me = new Mesh(g, m);
      me.position.set(x, y, z);
      this.door.add(me);
    };
    dbox(0.35, 3.1, 0.5, frameM, -1.5, 1.55, 0);
    dbox(0.35, 3.1, 0.5, frameM, 1.5, 1.55, 0);
    dbox(3.35, 0.4, 0.5, frameM, 0, 3.2, 0);
    dbox(0.06, 2.9, 0.06, glowA, -1.3, 1.5, 0.28);
    dbox(0.06, 2.9, 0.06, glowA, 1.3, 1.5, 0.28);
    dbox(2.7, 0.06, 0.06, glowA, 0, 2.95, 0.28);
    const pg = new PlaneGeometry(2.6, 2.9);
    const pm = new MeshBasicMaterial({ color: new Color(0.1, 0.55, 0.8), transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    this.disposables.push(pg, pm);
    this.doorPanel = new Mesh(pg, pm);
    this.doorPanel.position.set(0, 1.5, 0.05);
    this.door.add(this.doorPanel);
    const st = signTexture('REPAIR BAY');
    const sg = new PlaneGeometry(2.6, 0.65);
    const sm = new MeshBasicMaterial({ map: st, toneMapped: false });
    this.disposables.push(st, sg, sm);
    const sign = new Mesh(sg, sm);
    sign.position.set(0, 3.75, 0.0);
    this.door.add(sign);
    this.group.add(this.stretcher, this.door);
    // parked far below the floor: visible (so the shader programs precompile) but never in view
    this.group.position.set(0, -80, 0);
    scene.add(this.group);
  }

  // ---- sequence ------------------------------------------------------------------------------------------------

  begin(loser: Fighter, winner: Fighter, parts: Array<{ f: Fighter; part: PartKey; holder: Group }>): void {
    const host = this.host;
    this.loser = loser;
    this.winner = winner;
    this.t = 0;
    this.done = false;
    this.attached = false;
    this.gestureDone = false;
    this.closeT = -1;
    this.gHand = null;
    this.group.position.set(0, 0, 0);
    this.stretcher.position.set(0, -80, 0);
    host.debris.update(0);
    const bot = loser.bot;
    const J = bot.joints;
    // where is the loser and which way does its head point?
    bot.root.updateMatrixWorld(true);
    J.pelvis.getWorldPosition(_v);
    const head = J.head;
    if (!loser.detached.head) head.getWorldPosition(_w);
    else J.chest.getWorldPosition(_w);
    this.headDir.set(_w.x - _v.x, 0, _w.z - _v.z);
    if (this.headDir.lengthSq() < 0.01) this.headDir.set(Math.sin(loser.yaw), 0, Math.cos(loser.yaw));
    this.headDir.normalize();
    this.bodyYaw = Math.atan2(this.headDir.x, this.headDir.z);
    _box.setFromObject(bot.root, true);
    _box.getCenter(this.bodyCenter);
    this.bodyMinY = _box.min.y;
    // free the root from the animator so the stage can lift / carry it
    loser.anim.manualRoot = true;
    loser.state = 'ko';
    loser.runner.holdInput = true;
    host.world.apothem = 40;
    // door on the nearer side of the ring
    this.doorSide = this.bodyCenter.x >= 0 ? 1 : -1;
    this.doorPos.set(this.doorSide * 8.7, 0, 0);
    this.door.position.copy(this.doorPos);
    this.door.rotation.y = this.doorSide > 0 ? -Math.PI / 2 : Math.PI / 2;
    // path
    this.start.set(this.doorSide * 8.4, 1.6, -2.6);
    const perp = _v.set(-this.headDir.z, 0, this.headDir.x);
    if (perp.z > 0) perp.multiplyScalar(-1); // arrive from the far side, away from the camera
    // hover alongside on the side facing the door
    this.hover.set(this.bodyCenter.x + perp.x * 1.7, 0.62, this.bodyCenter.z + perp.z * 1.7);
    const rc = host.world.rng;
    this.caption = rc.chance(0.5) ? CAPTIONS[0] : CAPTIONS[rc.int(0, CAPTIONS.length)];
    this.headPart = null;
    this.slots = [];
    // parts: collect and plan their slots on the slab
    const offs: Record<string, [number, number]> = { armL: [0.86, 0.6], armR: [-0.86, 0.6], legL: [0.8, -0.2], legR: [-0.8, -0.2], head: [-0.74, 1.0] };
    for (const p of parts) {
      if (p.f !== loser) continue;
      host.debris.remove(p.holder);
      const slot = new Vector3();
      const targetQ = new Quaternion();
      const o = offs[p.part] ?? [0.6, 0];
      if (p.part === 'head') {
        slot.set(o[0], this.slabTop + 0.2, o[1]);
        targetQ.setFromEuler(new Euler(0, 0.4, Math.PI / 2));
      } else {
        slot.set(o[0], this.slabTop + 0.1, o[1] + 0.9);
        targetQ.setFromAxisAngle(_v.set(1, 0, 0), Math.PI / 2);
      }
      this.slots.push({ f: p.f, part: p.part, holder: p.holder, from: p.holder.position.clone(), fromQ: p.holder.quaternion.clone(), slotLocal: slot, targetQ });
      if (p.part === 'head') this.headPart = this.slots[this.slots.length - 1];
    }
    host.hud.setPhaseVisible(false);
    host.hud.hideCaption();
    host.cam.focus.set(this.bodyCenter.x, 0.8, this.bodyCenter.z);
    host.cam.travel.set(this.doorSide, 0, 0);
    sfx('sfx:hover', { gain: 0.8 });
    sfx('sfx:ui', { kind: 'whoosh' });
    loser.anim.rootY = 0;
    this.blinkBase = loser.detached.head ? 0.8 : 0;
    this.measured = false;
    this.restOffset = -this.bodyMinY;
    this.rollFix = false;
    this.fadeT = 0;
    this.winkT = -1;
  }

  /** world transform helpers */
  private setStretcher(x: number, y: number, z: number, yaw: number, roll = 0, pitch = 0): void {
    const s = this.stretcher;
    s.position.set(x, y, z);
    s.rotation.set(pitch, yaw, roll, 'YXZ');
  }

  update(dt: number): void {
    const L = this.loser;
    if (!L) return;
    this.t += dt;
    const t = this.t;
    const host = this.host;
    const P = host.particles;
    const s = this.stretcher;
    const bot = L.bot;
    const bob = Math.sin(t * 3.1) * 0.035;
    // ---- A: fly in (0..1.6)
    if (t < 1.7) {
      const u = ease(E.out3, clamp(t / 1.6, 0, 1));
      const x = lerp(this.start.x, this.hover.x, u);
      const y = lerp(this.start.y, this.hover.y, u) + bob;
      const z = lerp(this.start.z, this.hover.z, u);
      const yaw = lerp(this.bodyYaw + (this.doorSide > 0 ? 0.9 : -0.9), this.bodyYaw, u);
      this.setStretcher(x, y, z, yaw, Math.sin(t * 2.4) * 0.03 * (1 - u), (1 - u) * -0.12);
    }
    // ---- B: lift the loser, lay out the parts, slide the stretcher underneath (1.7..3.1)
    if (t >= 1.7 && t < 3.2) {
      const lift = smoothstep(0, 1, clamp((t - 1.7) / 0.9, 0, 1));
      const slide = smoothstep(0, 1, clamp((t - 2.25) / 0.85, 0, 1));
      if (!this.measured && t > 2.45) {
        // the on-the-back pose has settled: measure how far the lowest point sits below the root
        _box.setFromObject(bot.root, true);
        this.restOffset = bot.root.position.y - _box.min.y;
        this.measured = true;
      }
      bot.root.position.y = lift * (this.hover.y + this.slabTop + 0.035 + this.restOffset) + Math.sin(t * 5) * 0.012 * lift;
      bot.root.rotation.y = this.bodyYaw + Math.PI;
      const k = 1 - slide;
      this.setStretcher(
        lerp(this.bodyCenter.x, this.hover.x, k), this.hover.y + bob * 0.5, lerp(this.bodyCenter.z, this.hover.z, k), this.bodyYaw, 0, 0,
      );
      // beam
      const bmat = this.beam.material as MeshBasicMaterial;
      bmat.opacity = 0.2 * Math.sin(clamp((t - 1.7) / 1.4, 0, 1) * Math.PI);
      this.beam.visible = bmat.opacity > 0.002;
      this.beam.position.set(this.bodyCenter.x, 0.45, this.bodyCenter.z);
      this.beam.scale.set(1.0, 1.0 + lift * 0.4, 1.0);
      if (this.fadeT <= 0) this.fadeT = 0;
      if (Math.random() < 0.5) P.sparks(this.bodyCenter.x + (Math.random() - 0.5) * 1.2, 0.05, this.bodyCenter.z + (Math.random() - 0.5) * 1.2, 0, 1, 0, 1, 1.6, 0.4, 1.3, 2.4);
      // the missing parts hop onto the stretcher
      for (const sl of this.slots) {
        const u = ease(E.io2, clamp((t - 1.9) / 1.0, 0, 1));
        _v.copy(sl.slotLocal).applyMatrix4(_m.compose(s.position, _q.setFromEuler(s.rotation), _w.set(1, 1, 1)));
        sl.holder.position.lerpVectors(sl.from, _v, u);
        sl.holder.position.y += Math.sin(u * Math.PI) * 0.8;
        _q2.setFromEuler(s.rotation).multiply(sl.targetQ);
        sl.holder.quaternion.slerpQuaternions(sl.fromQ, _q2, u);
      }
    }
    // switch to the on-the-back pose at the start of the lift
    if (t >= 1.7 && !this.rollFix) {
      this.rollFix = true;
      L.anim.interrupt(0.5);
      L.runner.start(MOVES.lying, 1);
      L.state = 'ko';
      sfx('sfx:ui', { kind: 'pop' });
    }
    if (t >= 3.2 && !this.attached) this.attach();
    // ---- C: float off to the REPAIR BAY (3.2..8.0)
    if (t >= 3.2) {
      const u = clamp((t - 3.2) / 4.9, 0, 1);
      const sp = ease(E.io2, u);
      // path: from the ring towards the door, rising over the walls
      const from = this.p0;
      const tx = this.doorPos.x - this.doorSide * 0.4;
      const x = lerp(from.x, tx, sp);
      const z = lerp(from.z, 0, smoothstep(0, 1, clamp(u * 1.6, 0, 1)));
      const wallLift = smoothstep(4.2, 5.8, Math.abs(x)) * 0.55;
      const y = this.hover.y + wallLift + bob + Math.sin(t * 1.7) * 0.03;
      // heading: head toward the door, turning smoothly
      const heading = Math.atan2(this.doorSide, 0);
      // the heading turn waits until the gag close-up is over (a stable subject for the shot)
      const turn = smoothstep(GESTURE_T + CLOSEUP_HOLD - 0.2, GESTURE_T + CLOSEUP_HOLD + 0.8, t);
      this.heading = this.heading + angleDiffLocal(this.heading, heading) * (1 - Math.exp(-1.5 * dt * turn));
      this.setStretcher(x, y, z, this.heading, Math.sin(t * 2.2) * 0.04, -0.03 + Math.sin(t * 1.3) * 0.015);
      (this.beam.material as MeshBasicMaterial).opacity = 0;
      this.beam.visible = false;
      // gesture and gag caption
      if (!this.gestureDone && t > GESTURE_T) this.doGesture();
      if (this.winkT < 0 && this.headPart && t > 5.2) this.winkT = 0;
      if (this.winkT >= 0) this.winkT += dt;
      // dust of light under the pads
      if (Math.random() < 0.25) P.sparks(s.position.x, s.position.y - 0.1, s.position.z, 0, -0.5, 0, 1, 1.2, 0.4, 1.2, 2.2);
      // arrival: the door flares, the stretcher shrinks into it
      if (t > 7.4) {
        const f = clamp((t - 7.4) / 0.8, 0, 1);
        this.group.scale.setScalar(1);
        s.scale.setScalar(1 - f * 0.9);
        (this.doorPanel.material as MeshBasicMaterial).color.setRGB(0.1 + f * 1.1, 0.55 + f * 1.1, 0.8 + f * 1.1);
        if (f > 0.99 && !this.done) {
          this.done = true;
          P.confetti(this.doorPos.x, 2.4, 0, 40, 1.4, 2);
          P.sparks(this.doorPos.x, 1.5, 0, -this.doorSide, 0.4, 0, 24, 5, 0.6, 1.4, 2.4);
          sfx('sfx:ui', { kind: 'stinger' });
          sfx('sfx:hover', { gain: 0 });
        }
      }
    }
    if (this.attached) {
      const k = 1 - Math.exp(-3.2 * dt);
      this.bodyFixApplied.lerp(this.bodyFix, k);
      bot.root.position.copy(this.bodyBase).add(this.bodyFixApplied);
    }
    // ---- ambient motion: pads pulse, flames flicker, rotors spin, drones lead the stretcher
    const pulse = 0.85 + 0.15 * Math.sin(t * 9);
    for (const g of this.glows) g.scale.setScalar(pulse);
    for (const f of this.flames) f.scale.set(1, 0.8 + 0.4 * Math.sin(t * 40 + f.position.x * 9), 1);
    for (const r of this.rotors) r.rotation.y += dt * 38;
    this.updateDrones(t);
    this.updateWinner();
  }

  private updateDrones(t: number): void {
    const s = this.stretcher;
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -0.8 : 0.8;
      _v.set(sx + Math.sin(t * 2.1 + i) * 0.08, 0.55 + Math.sin(t * 3.3 + i * 2) * 0.1, 2.85 + Math.sin(t * 1.7 + i) * 0.12);
      _q.setFromEuler(s.rotation);
      _v.applyQuaternion(_q).add(s.position);
      this.drones[i].position.copy(_v);
      this.drones[i].quaternion.copy(_q);
      this.drones[i].rotateZ(Math.sin(t * 2.4 + i) * 0.12);
    }
  }

  private updateWinner(): void {
    const w = this.winner;
    if (!w) return;
    // the winner watches the stretcher go
    w.faceYaw = Math.atan2(this.stretcher.position.x - w.x, this.stretcher.position.z - w.z);
  }

  /** the stretcher and everything on it become one rigid group */
  private attach(): void {
    this.attached = true;
    const s = this.stretcher;
    const L = this.loser!;
    const bot = L.bot;
    s.updateMatrixWorld(true);
    s.attach(bot.root);
    bot.root.updateMatrixWorld(true);
    for (const sl of this.slots) s.attach(sl.holder);
    this.p0.copy(s.position);
    this.heading = this.bodyYaw;
    // centre the body on the slab: the offset eases in over the first part of the flight (no pop)
    _box.setFromObject(bot.root, true);
    _box.getCenter(_v);
    s.worldToLocal(_v);
    _w.set(0, _box.min.y, 0);
    s.worldToLocal(_w);
    this.bodyBase.copy(bot.root.position);
    this.bodyFix.set(-_v.x, this.slabTop - 0.1 - _w.y, -_v.z - 0.1);
    this.bodyFixApplied.set(0, 0, 0);
    this.bodyOffset.copy(bot.root.position);
    // the slots snap to their exact positions
    for (const sl of this.slots) {
      sl.holder.position.copy(sl.slotLocal);
      sl.holder.quaternion.copy(sl.targetQ);
    }
    sfx('sfx:ui', { kind: 'tick' });
  }

  private doGesture(): void {
    const L = this.loser!;
    this.gestureDone = true;
    const host = this.host;
    host.hud.caption(this.caption);
    sfx('sfx:ui', { kind: 'pop' });
    const g = this.forceGesture ?? GESTURES[host.world.rng.int(0, GESTURES.length)];
    // a hand on the body pops up (the one nearest the camera, so the gesture reads); with no arms left a loose arm on the slab does it
    const arms = [0, 1].filter((i) => L.armPresent(i));
    if (arms.length) {
      let best = arms[0];
      let bd = Infinity;
      for (const i of arms) {
        L.bot.joints.hand[L.anim.sideOf(i)].getWorldPosition(_v);
        const d = _v.distanceToSquared(host.camera.position);
        if (d < bd) { bd = d; best = i; }
      }
      const side = L.anim.sideOf(best);
      const id = `lying${g}${best}`;
      L.anim.interrupt(0.3);
      L.runner.start(MOVES[id] ?? MOVES.lying, 1);
      this.gHand = L.bot.joints.hand[side];
      this.gSide = side;
    } else {
      const arm = this.slots.find((sl) => sl.part === 'armL' || sl.part === 'armR');
      if (arm) {
        const { side } = slotOf(arm.part);
        const sd = side === 'L' ? 'L' : 'R';
        arm.f.bot.setHandPose(sd, g === 'Peace' ? 'peace' : g === 'Thumb' ? 'thumbsUp' : g === 'Guns' ? 'point' : 'open');
        this.armUp = arm;
        this.gHand = arm.f.bot.joints.hand[sd];
        this.gSide = sd;
      }
    }
    // cut to the 3/4 close-up (snapped: a hard cut), held while the hand pops up and sits there
    if (this.gHand) {
      this.closeT = 0;
      this.gestureAt = this.t;
      this.placeCloseup();
      // (the cut-in itself waits CLOSE_CUT_DELAY s in render(): at t = 0 the hand still lies flat and the V is nowhere near the lens)
      this.closeCamOn = false;
    }
  }

  /** world position of a finger tip (leaf bone extended along its segment) */
  private fingerTip(name: string, out: Vector3): boolean {
    const h = this.gHand!;
    const b0 = h.getObjectByName(`${name}0.${this.gSide}`);
    const b1 = h.getObjectByName(`${name}1.${this.gSide}`);
    if (!b0 || !b1) return false;
    b0.getWorldPosition(_f);
    b1.getWorldPosition(out);
    out.addScaledVector(_f.negate().add(out), 0.9);
    return true;
  }

  /** frame the raised hand from the front (palm towards the lens), the V sized to ~35 % of the frame height whatever the maker */
  private placeCloseup(): void {
    const cam = this.host.cam;
    const hand = this.gHand!;
    hand.getWorldPosition(_v);
    const wrist = _m1.copy(_v);
    const ti = _ti.set(0, 0, 0);
    const tm = _tm.set(0, 0, 0);
    const okI = this.fingerTip('index', ti);
    const okM = this.fingerTip('middle', tm);
    const tip = _w.copy(okI && okM ? ti.add(tm).multiplyScalar(0.5) : wrist);
    if (!(okI && okM)) tip.y += 0.25;
    // palm normal: the side the curled ring finger folds towards (the camera goes there: palm forward)
    const along = _v.copy(tip).sub(wrist).normalize();
    const n = _n.set(0, 0, 0);
    const r0 = hand.getObjectByName(`ring0.${this.gSide}`);
    const r1 = hand.getObjectByName(`ring1.${this.gSide}`);
    if (r0 && r1) {
      r1.getWorldPosition(_a2);
      r0.getWorldPosition(_f);
      n.copy(_a2).sub(_f);
      n.addScaledVector(along, -n.dot(along));
    }
    if (n.lengthSq() < 1e-6) {
      const a2 = _a2.copy(okM ? tm : tip).sub(wrist);
      n.copy(along).cross(a2);
    }
    if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
    n.normalize();
    n.y *= 0.5;
    n.normalize();
    _q.setFromAxisAngle(UP, 0.18);
    n.applyQuaternion(_q);
    const c = _c.copy(wrist).lerp(tip, 0.95);
    const ext = Math.max(0.2, wrist.distanceTo(tip) * 0.5);
    const fov = 32;
    const dist = ext / (0.35 * 2 * Math.tan((fov * Math.PI) / 360));
    cam.closeP.copy(c).addScaledVector(n, dist);
    cam.closeP.y += 0.06 * dist;
    cam.closeL.copy(c);
    cam.closeFov = fov;
  }
  private armUp: PartSlot | null = null;
  private closeCamOn = false;
  private gestureAt = 0;
  private gSide: 'L' | 'R' = 'L';

  render(dt: number): void {
    const L = this.loser;
    if (!L) return;
    const host = this.host;
    const s = this.stretcher;
    // keep the loser's detached head popping and blinking
    if (this.headPart && this.attached) {
      const h = this.headPart.holder;
      if (this.winkT >= 0) {
        // turn to the camera, then blink the optics
        const u = smoothstep(0, 1, clamp(this.winkT / 0.7, 0, 1));
        h.getWorldPosition(_v);
        _m.lookAt(host.camera.position, _v, _w.set(0, 1, 0).applyQuaternion(_q.setFromEuler(s.rotation)));
        _q2.setFromRotationMatrix(_m);
        // convert to the stretcher's local frame
        _q.setFromEuler(s.rotation).invert();
        _q2.premultiply(_q);
        h.quaternion.slerp(_q2, u * 0.25 + (this.winkT > 0.7 ? 0.2 : 0));
        const ph = (this.winkT - 0.7) % 1.2;
        const closed = this.winkT > 0.8 && ph > 0 && ph < 0.14;
        if (closed !== (this.lastBlink === 1)) {
          this.lastBlink = closed ? 1 : 0;
          L.bot.setPartDamage('head', 'C', closed ? 1 : this.blinkBase);
        }
      }
    }
    if (this.armUp) {
      const h = this.armUp.holder;
      _q.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI / 2 + 0.2);
      h.quaternion.slerp(_q.multiply(this.armUp.targetQ), 0.04);
      h.quaternion.slerp(_q2.setFromAxisAngle(_v.set(0, 0, 1), 0), 0);
    }
    // the gag: finger scale x1.3 pops in with the raise; the close-up holds, then pulls back to the tracking shot
    if (this.gHand) {
      const k = this.closeT >= 0 ? this.closeT : 9;
      const pop = HAND_SCALE * (1 + 0.18 * Math.exp(-Math.max(0, k - 0.45) * 6) * Math.sin(Math.min(1, k / 0.45) * Math.PI * 0.5));
      this.gHand.scale.setScalar(1 + (pop - 1) * smoothstep(0, 1, clamp(k / 0.45, 0, 1)));
    }
    if (this.closeT >= 0) {
      // driven by stage time, not render frames (the sim may step several times per rendered frame)
      this.closeT = this.t - this.gestureAt;
      if (!this.closeCamOn && this.closeT >= CLOSE_CUT_DELAY) {
        this.closeCamOn = true;
        this.placeCloseup();
        host.cam.setMode('closeup', true);
        sfx('sfx:ui', { kind: 'whoosh' });
      }
      if (this.closeT >= CLOSEUP_HOLD) {
        this.closeT = -2;
        host.cam.setMode('stretcher', true);
      } else this.placeCloseup();
    }
    // camera tracks the stretcher
    this.host.cam.focus.set(s.position.x, this.attached ? s.position.y : 0.8, s.position.z);
    const sp = this.attached ? Math.abs(this.p0.x - s.position.x) : 0;
    void sp;
    host.cam.travel.set(this.doorSide, 0, 0);
    void dt;
  }

  end(): void {
    /* nothing: the match finishes right after */
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group.removeFromParent();
  }
}

function angleDiffLocal(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
