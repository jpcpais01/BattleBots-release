import {
  type BufferGeometry,
  Group,
  Mesh,
  Quaternion,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Vector3,
  Bone,
} from 'three';
import { Stance } from '../anim/stance';
import { Rng, hashString } from '../core/rng';
import { BotMaterialHandle } from '../render/materials/botMaterial';
import { SCRAP_PAINTS, MANUFACTURERS } from './data/manufacturers';
import { deriveStats, resolveBuild, type BuildParts, type DerivedStats } from './data/stats';
import type { BotBuild, Livery, MakerId, PartDef, Side, Slot } from './data/types';
import { buildPartGeometry, releasePart, retainPart } from './geo/parts';
import type { BuiltPart } from './geo/parts/common';
import { DIGITS } from './geo/parts/common';
import { computeRigDims, createHurtboxes, createJoints, poseHand, type HandPoseName, type Hurtbox, type Joints, type RigDims, type SideKey } from './rig';

/** One rigid (or skinned) renderable of a part. */
export interface PartMesh {
  slot: Slot;
  side: Side;
  segment: string;
  mesh: Mesh | SkinnedMesh;
  mat: BotMaterialHandle;
  joint: Object3D;
}

export interface PartState {
  slot: Slot;
  side: Side;
  part: PartDef;
  meshes: PartMesh[];
  damage: number;
  detached: boolean;
  /** the joint whose subtree is removed when the part detaches */
  detachRoot: Object3D | null;
}

export function liveryFor(part: PartDef): Livery {
  const base = MANUFACTURERS[part.maker].livery;
  if (part.maker === 'scrapyard') {
    const pal = SCRAP_PAINTS[part.geoSeed % SCRAP_PAINTS.length];
    return { ...base, primary: pal.primary, secondary: pal.secondary };
  }
  return base;
}

export interface AssembleOptions {
  name?: string;
  seed?: number;
}

/** which slots cast shadows (low tier: torso block only, so the shadow pass is a handful of draws) */
let shadowSlots: ReadonlySet<Slot> | null = null;
export function setShadowCasters(mode: 'all' | 'torso'): void {
  shadowSlots = mode === 'torso' ? new Set<Slot>(['head', 'chest', 'core']) : null;
}

/** joint (of the leg chain) in whose frame each leg model socket is authored */
const LEG_SOCKET_JOINT: Record<string, 'thigh' | 'shin' | 'foot'> = { knee: 'thigh', kneeBlade: 'thigh', ankle: 'shin', booster: 'shin', exhaust: 'shin', toe: 'foot', heel: 'foot', arc: 'foot' };

export class Bot {
  readonly name: string;
  readonly build: BotBuild;
  readonly parts: BuildParts;
  readonly stats: DerivedStats;
  readonly rig: RigDims;
  readonly joints: Joints;
  readonly root: Group;
  readonly hurtboxes: Hurtbox[];
  readonly sockets: Record<string, Object3D> = {};
  readonly states: PartState[] = [];
  readonly stance: Stance;
  readonly makers: MakerId[];
  /** vertical footprint helpers */
  readonly height: number;
  readonly mass: number;

  /** true when the M2 Animator drives the joints (skips the M1 idle stance) */
  externalAnim = false;
  /** the last part that was detached (replays re-attach it to show the frames before it came off) */
  lastDetach: { root: Object3D; parent: Object3D; holder: Group; pos: Vector3; quat: Quaternion; scale: Vector3; hpos?: Vector3; hquat?: Quaternion; hscale?: Vector3 } | null = null;

  private rng: Rng;
  private tmpV = new Vector3();
  /** skinned-hand skeletons (each owns a bone texture) and the cached part ids this bot holds, released in dispose() */
  private readonly skeletons: Skeleton[] = [];
  private retained: string[] = [];
  private disposed = false;

  constructor(build: BotBuild, opts: AssembleOptions = {}) {
    this.build = build;
    this.name = opts.name ?? 'BOT';
    this.parts = resolveBuild(build);
    this.stats = deriveStats(build);
    this.rig = computeRigDims(this.parts);
    this.joints = createJoints(this.rig);
    this.root = this.joints.root;
    this.height = this.rig.height;
    this.mass = this.stats.mass;
    this.rng = new Rng((opts.seed ?? 1) ^ hashString(this.name));
    this.makers = Array.from(new Set(Object.values(this.parts).map((p) => p.maker)));
    this.retained = Array.from(new Set(Object.values(this.parts).map((p) => p.id)));
    for (const id of this.retained) retainPart(id);
    this.attachParts();
    this.hurtboxes = createHurtboxes(this.parts, this.rig, this.joints);
    this.stance = new Stance(this, this.rng.range(0, 6));
    this.root.updateMatrixWorld(true);
    this.stance.apply(0);
    this.root.updateMatrixWorld(true);
  }

  // ---- construction ---------------------------------------------------------------------

  private makeMesh(slot: Slot, side: Side, segment: string, geo: BufferGeometry, part: PartDef, joint: Object3D, skinned = false): PartMesh {
    const mat = new BotMaterialHandle({ livery: liveryFor(part), seed: hashString(`${part.id}.${side}.${segment}`) % 9973, skinned });
    const mesh = skinned ? new SkinnedMesh(geo, mat.material) : new Mesh(geo, mat.material);
    mesh.name = `${slot}.${side}.${segment}`;
    mesh.castShadow = !skinned && (shadowSlots === null || shadowSlots.has(slot));
    mesh.receiveShadow = true;
    if (skinned) mesh.frustumCulled = false;
    joint.add(mesh);
    return { slot, side, segment, mesh, mat, joint };
  }

  private addSocket(name: string, joint: Object3D, p: [number, number, number]): void {
    const o = new Object3D();
    o.name = `socket.${name}`;
    o.position.set(p[0], p[1], p[2]);
    joint.add(o);
    this.sockets[name] = o;
  }

  private attachParts(): void {
    const J = this.joints;
    const { head, chest, core, arms, fists, legs } = this.parts;
    const mk = (slot: Slot, side: Side, part: PartDef): PartState => {
      const st: PartState = { slot, side, part, meshes: [], damage: 0, detached: false, detachRoot: null };
      this.states.push(st);
      return st;
    };

    // centered parts
    const hb = buildPartGeometry(head).L;
    const hs = mk('head', 'C', head);
    hs.meshes.push(this.makeMesh('head', 'C', 'head', hb.segments.head, head, J.head));
    hs.detachRoot = J.head;
    this.addSocket('head.visor', J.head, hb.sockets.visor ?? [0, 0.15, 0.15]);

    const cb = buildPartGeometry(chest).L;
    mk('chest', 'C', chest).meshes.push(this.makeMesh('chest', 'C', 'chest', cb.segments.chest, chest, J.chest));
    this.addSocket('chest.reactor', J.chest, cb.sockets.reactor ?? [0, 0.3, 0.2]);

    const kb = buildPartGeometry(core).L;
    mk('core', 'C', core).meshes.push(this.makeMesh('core', 'C', 'core', kb.segments.core, core, J.pelvis));

    // paired parts
    const sides: SideKey[] = ['L', 'R'];
    const armPair = buildPartGeometry(arms);
    const fistPair = buildPartGeometry(fists);
    const legPair = buildPartGeometry(legs);
    for (const s of sides) {
      const ab = (s === 'L' ? armPair.L : armPair.R) as BuiltPart;
      const as = mk('arms', s, arms);
      as.meshes.push(this.makeMesh('arms', s, 'upper', ab.segments.upper, arms, J.upperArm[s]));
      as.meshes.push(this.makeMesh('arms', s, 'fore', ab.segments.fore, arms, J.forearm[s]));
      as.detachRoot = J.clav[s];

      const fb = (s === 'L' ? fistPair.L : fistPair.R) as BuiltPart;
      const fs = mk('fists', s, fists);
      fs.meshes.push(this.makeHand(s, fb, fists));
      fs.detachRoot = J.hand[s];
      for (const [k, v] of Object.entries(fb.hand!.sockets)) this.addSocket(`fist.${s}.${k}`, J.hand[s], v);

      const lb = (s === 'L' ? legPair.L : legPair.R) as BuiltPart;
      const ls = mk('legs', s, legs);
      ls.meshes.push(this.makeMesh('legs', s, 'thigh', lb.segments.thigh, legs, J.thigh[s]));
      ls.meshes.push(this.makeMesh('legs', s, 'shin', lb.segments.shin, legs, J.shin[s]));
      ls.meshes.push(this.makeMesh('legs', s, 'foot', lb.segments.foot, legs, J.foot[s]));
      ls.detachRoot = J.thigh[s];
      this.addSocket(`foot.${s}.sole`, J.foot[s], lb.sockets.sole ?? [0, -0.1, 0.1]);
      // the special devices of the leg models (booster, exhaust, heel blade, knee blade, arc emitter ...) as `leg.<side>.<name>`, parented to the joint the model authors them in
      for (const [k, v] of Object.entries(lb.sockets)) {
        const jn = LEG_SOCKET_JOINT[k];
        if (jn && k !== 'sole') this.addSocket(`leg.${s}.${k}`, J[jn][s], v);
      }
    }
  }

  private makeHand(side: SideKey, fb: BuiltPart, part: PartDef): PartMesh {
    const hand = fb.hand!;
    const J = this.joints;
    const bones: Bone[] = [J.hand[side]];
    for (let i = 1; i < hand.bones.length; i++) {
      const def = hand.bones[i];
      const b = new Bone();
      b.name = `${def.name}.${side}`;
      b.position.set(def.pos[0], def.pos[1], def.pos[2]);
      bones[def.parent].add(b);
      bones.push(b);
    }
    // finger handles: fingers[digit][seg]
    const fingers: Bone[][] = [];
    for (let d = 0; d < DIGITS.length; d++) fingers.push([bones[1 + d * 2], bones[2 + d * 2]]);
    J.fingers[side] = fingers;
    J.root.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    this.skeletons.push(skeleton);
    const pm = this.makeMesh('fists', side, 'hand', hand.geometry, part, J.hand[side], true);
    (pm.mesh as SkinnedMesh).bind(skeleton);
    poseHand(fingers, side, 'fist');
    return pm;
  }

  // ---- queries --------------------------------------------------------------------------

  state(slot: Slot, side: Side = 'C'): PartState | undefined {
    return this.states.find((s) => s.slot === slot && (s.side === side || s.side === 'C'));
  }

  /** all states of a slot (both sides for paired slots) */
  slotStates(slot: Slot): PartState[] {
    return this.states.filter((s) => s.slot === slot);
  }

  get meshes(): PartMesh[] {
    return this.states.flatMap((s) => s.meshes);
  }

  get drawCalls(): number {
    return this.states.reduce((n, s) => n + (s.detached ? 0 : s.meshes.length), 0);
  }

  get triangles(): number {
    let n = 0;
    for (const m of this.meshes) {
      const g = m.mesh.geometry;
      n += (g.getIndex() ? g.getIndex()!.count : g.getAttribute('position').count) / 3;
    }
    return n;
  }

  // ---- damage ---------------------------------------------------------------------------

  /** Set a part's damage state (0..1). side may be 'both' for paired slots. */
  setPartDamage(slot: Slot, side: Side | 'both', value: number): void {
    for (const st of this.slotStates(slot)) {
      if (side !== 'both' && side !== 'C' && st.side !== side) continue;
      st.damage = Math.min(1, Math.max(0, value));
      for (const m of st.meshes) m.mat.setDamage(st.damage);
    }
  }

  setAllDamage(value: number): void {
    for (const st of this.states) {
      st.damage = value;
      for (const m of st.meshes) m.mat.setDamage(value);
    }
  }

  getPartDamage(slot: Slot, side: Side = 'C'): number {
    return this.state(slot, side)?.damage ?? 0;
  }

  /**
   * Register an impact on a part. `worldPoint` optional: when omitted a random surface point of
   * the part's meshes is used (handy for previews/tests). Skinned hands only get scorch/heat.
   */
  hitPart(slot: Slot, side: Side | 'both' = 'both', strength = 0.8, worldPoint?: Vector3): void {
    for (const st of this.slotStates(slot)) {
      if (side !== 'both' && side !== 'C' && st.side !== side) continue;
      if (st.detached || !st.meshes.length) continue;
      let pm = st.meshes[this.rng.int(0, st.meshes.length)];
      if (worldPoint && st.meshes.length > 1) {
        // the segment (upper arm / forearm / thigh ...) nearest to the contact point takes the dent
        let bd = Infinity;
        for (const m of st.meshes) {
          const g = m.mesh.geometry;
          if (!g.boundingSphere) g.computeBoundingSphere();
          const bs = g.boundingSphere!;
          m.mesh.updateWorldMatrix(true, false);
          this.tmpV.copy(bs.center).applyMatrix4(m.mesh.matrixWorld);
          const d = this.tmpV.distanceTo(worldPoint) - bs.radius;
          if (d < bd) {
            bd = d;
            pm = m;
          }
        }
      }
      const local = this.tmpV;
      if (worldPoint) {
        local.copy(worldPoint);
        pm.mesh.updateWorldMatrix(true, false);
        pm.mesh.worldToLocal(local);
      } else {
        const pos = pm.mesh.geometry.getAttribute('position');
        const nor = pm.mesh.geometry.getAttribute('normal');
        // bias towards outward-facing, forward-ish vertices so dents are visible to the camera
        let best = -1;
        let bestScore = -1e9;
        for (let tries = 0; tries < 24; tries++) {
          const k = this.rng.int(0, pos.count);
          const sc = nor.getZ(k) * 0.6 + Math.abs(nor.getX(k)) * 0.3 + this.rng.next() * 0.5 - Math.abs(nor.getY(k)) * 0.3;
          if (sc > bestScore) { bestScore = sc; best = k; }
        }
        local.set(pos.getX(best), pos.getY(best), pos.getZ(best));
      }
      pm.mat.addHit(local, strength, 0.07 + 0.05 * this.rng.next());
    }
  }

  clearHits(): void {
    for (const m of this.meshes) m.mat.clearHits();
  }

  // ---- detachment -----------------------------------------------------------------------

  /**
   * Detach a part: its joint subtree (arm incl. hand, hand only, leg, head) is re-parented into a
   * new Group (world transform preserved) that the caller owns (debris / stretcher gag). Returns
   * null for non-detachable (chest/core) or already detached parts.
   */
  detachPart(slot: Slot, side: Side = 'C', into?: Object3D): Group | null {
    const st = this.state(slot, side);
    if (!st || st.detached || !st.detachRoot) return null;
    this.root.updateMatrixWorld(true);
    const holder = new Group();
    holder.name = `detached.${slot}.${side}`;
    // holder pivot = the joint being detached, so debris physics rotates the part about its own origin
    st.detachRoot.getWorldPosition(holder.position);
    st.detachRoot.getWorldQuaternion(holder.quaternion);
    const parent = into ?? this.root.parent;
    if (parent) {
      parent.worldToLocal(holder.position);
      parent.add(holder);
    }
    holder.updateMatrixWorld(true);
    // remembered for the instant replays: where the part sat on the body before it came off
    const dr = st.detachRoot;
    this.lastDetach = { root: dr, parent: dr.parent as Object3D, holder, pos: dr.position.clone(), quat: dr.quaternion.clone(), scale: dr.scale.clone() };
    holder.attach(st.detachRoot);
    this.lastDetach.hpos = st.detachRoot.position.clone();
    this.lastDetach.hquat = st.detachRoot.quaternion.clone();
    this.lastDetach.hscale = st.detachRoot.scale.clone();
    st.detached = true;
    if (slot === 'arms') {
      const f = this.states.find((s) => s.slot === 'fists' && s.side === st.side);
      if (f) f.detached = true;
    }
    return holder;
  }

  /** Pose a hand (fist / open / point / thumbsUp / peace / relaxed). side 'both' = both hands. */
  setHandPose(side: SideKey | 'both', pose: HandPoseName): void {
    if (side !== 'R') this.stance.handsL = pose;
    if (side !== 'L') this.stance.handsR = pose;
  }

  // ---- per-frame ------------------------------------------------------------------------

  update(dt: number): void {
    if (!this.externalAnim) this.stance.update(dt);
    const states = this.states;
    for (let i = 0; i < states.length; i++) {
      const ms = states[i].meshes;
      for (let j = 0; j < ms.length; j++) if (ms[j].mat.busy) ms[j].mat.update(dt);
    }
  }

  /** Free everything this bot owns on the GPU: materials, hand bone textures and (when unshared) the part geometry. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const st of this.states) for (const m of st.meshes) m.mat.dispose();
    for (const sk of this.skeletons) sk.dispose();
    this.skeletons.length = 0;
    for (const id of this.retained) releasePart(id);
    this.retained.length = 0;
  }
}

export function assembleBot(build: BotBuild, opts?: AssembleOptions): Bot {
  return new Bot(build, opts);
}
