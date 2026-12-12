import {
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  BackSide,
  Vector3,
  Uniform,
  Texture,
  UniformsUtils,
  type Material,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { Bot, assembleBot } from '../bots/assemble';
import { MANUFACTURERS } from '../bots/data/manufacturers';
import { parseBuild } from '../bots/data/parts';
import type { BotBuild, MakerId, Side, Slot } from '../bots/data/types';
import { Geo, Mat, Var } from '../bots/geo/kit';
import type { HandPoseName } from '../bots/rig';
import { TurntableRig } from '../render/cameraRigs';
import { buildEnvironment, studioEnvConfig } from '../render/environment';
import { createKeyLight, createRimLight } from '../render/lights';
import { BotMaterialHandle, setBotRim } from '../render/materials/botMaterial';
import type { GradeConfig } from '../render/post';
import { Particles } from '../fx/particles';
import { MathUtils } from 'three';
import { EffectPass, SMAAEffect, SMAAPreset } from 'postprocessing';
import { bus } from '../core/events';
import type { GameScene, SceneContext } from './types';
import { applyShowroomPose } from './showroom';
import { StageSet } from './stageSet';

const BACKDROP_VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BACKDROP_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 cA; uniform vec3 cB; uniform vec3 cHaze; uniform vec3 cGlowA; uniform vec3 cGlowB;
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  float y = vDir.y;
  vec3 c = y > 0.0 ? mix(cA, cB, smoothstep(0.0, 0.75, y)) : cA;
  // soft studio glows behind the subject
  vec3 d1 = normalize(vec3(0.55, 0.3, -0.8));
  vec3 d2 = normalize(vec3(-0.7, 0.2, -0.65));
  c += cGlowA * pow(max(dot(vDir, d1), 0.0), 7.0) * 1.5;
  c += cGlowB * pow(max(dot(vDir, d2), 0.0), 9.0) * 1.1;
  // horizon haze band (matches the far floor colour)
  c += cHaze * exp(-((y * 5.5)*(y * 5.5)));
  c += (h21(gl_FragCoord.xy) - 0.5) * 0.0015;
  gl_FragColor = vec4(c, 1.0);
}`;

const FLOOR_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec2 vP;
void main(){
  vUv = textureMatrix * vec4(position, 1.0);
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FLOOR_FRAG = /* glsl */ `
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform vec3 uAccent;
uniform vec3 uFar;
varying vec4 vUv;
varying vec2 vP;
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv.xy / vUv.w;
  float r = length(vP);
  float blur = 0.0025 + r * 0.0012;
  vec3 rc = texture2D(tDiffuse, uv).rgb * 0.36;
  rc += texture2D(tDiffuse, uv + vec2(blur, 0.0)).rgb * 0.16;
  rc += texture2D(tDiffuse, uv - vec2(blur, 0.0)).rgb * 0.16;
  rc += texture2D(tDiffuse, uv + vec2(0.0, blur * 1.6)).rgb * 0.16;
  rc += texture2D(tDiffuse, uv - vec2(0.0, blur * 1.6)).rgb * 0.16;
  float fade = smoothstep(9.0, 0.8, r);
  float fres = 0.5 + 0.35 * smoothstep(0.0, 9.0, vP.y);
  // faint floor rings + tile joints + pool of light under the turntable
  float rings = smoothstep(0.03, 0.0, abs(fract(r * 0.5) - 0.5) - 0.47) * 0.5;
  vec2 gp = abs(fract(vP * 0.8 + 0.5) - 0.5);
  float joints = smoothstep(0.012, 0.0, min(gp.x, gp.y)) * smoothstep(12.0, 2.0, r);
  vec3 base = color + uAccent * (rings * 0.05 * smoothstep(8.0, 1.5, r)) + vec3(0.06, 0.08, 0.12) * joints * 0.55;
  base += vec3(0.05, 0.06, 0.08) * smoothstep(5.5, 0.0, r) * 0.6;
  // the lit wall and its strips glow in the polish further back (fake gloss, no extra pass)
  float back = smoothstep(1.0, 10.5, vP.y);
  base += uAccent * 0.085 * back * (0.55 + 0.45 * sin(vP.x * 0.55)) + vec3(0.03, 0.045, 0.07) * back;
  vec3 col = base + rc * (0.8 * fade * fres);
  col = mix(col, uFar, smoothstep(4.5, 15.0, r));
  col += (h21(gl_FragCoord.xy) - 0.5) * 0.0015;
  gl_FragColor = vec4(col, 1.0);
}`;

/** Dark studio garage: turntable, key + rim + kicker, planar floor reflection, drag/pinch/wheel. */
export class GarageScene implements GameScene {
  readonly id = 'garage';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 16 / 9, 0.1, 80);
  readonly grade: GradeConfig = {
    shadowTint: [0.92, 0.97, 1.12], highTint: [1.06, 1.0, 0.95], saturation: 1.14, contrast: 1.22, exposure: 1.0, lift: 0.1, grain: 0.05,
  };
  readonly tone = 'aces' as const;
  readonly rig: TurntableRig;
  bot: Bot;
  build: BotBuild;
  private turntable = new Group();
  private table: BotMaterialHandle;
  private keyLight: DirectionalLight;
  private disposables: Array<{ dispose(): void }> = [];
  /** menu-only SMAA pass (tiers whose fight scene runs without AA); lives on the shared composer only while this scene is current */
  private menuAaPass: EffectPass | null = null;
  private menuAaOff: (() => void) | null = null;
  private time = 0;
  private envTex: Texture;
  private floorMat: ShaderMaterial;
  private accent = new Color();
  private rimA!: DirectionalLight;
  private backdrop!: ShaderMaterial;
  private set!: StageSet;
  private rimB!: DirectionalLight;
  private fill!: DirectionalLight;
  /** hero 3/4 view: the idle turntable sways around this yaw instead of spinning the bot round to its side and back */
  heroYaw = 0.5;
  swayRange = 0.5;
  private spinSign = 1;
  /** idle sway speed (rad/s); set by Stage.frame */
  spinBase = 0.2;
  private tableMesh!: Mesh;
  readonly particles = new Particles(360, 0.07);
  private clock = 0;
  /** screen-space shift of the subject (fraction of the width; + moves it right) so UI panels do not cover the bot */
  viewShift = 0;
  viewShiftTarget = 0;
  private appliedShift = NaN;
  private versus: { group: Group; enemy: Bot } | null = null;
  private swap: { t: number; slot: Slot; items: Array<{ pm: { mesh: { position: Vector3; scale: Vector3 } }; sign: number }>; fired: boolean } | null = null;
  private shake = 0;
  /** the garage keeps rendering (idle spin etc.) while true */
  interactive = true;

  constructor(private ctx: SceneContext) {
    const { quality, opts } = ctx;
    const maker = (opts.build && !opts.build.startsWith('{') && !opts.build.includes(':') ? opts.build : 'kodiak') as MakerId;
    this.build = parseBuild(opts.build ?? null, maker);
    const lead = MANUFACTURERS[maker in MANUFACTURERS ? maker : 'kodiak'];
    this.accent.set(lead.accent);

    this.rig = new TurntableRig(this.camera);
    this.rig.attach(ctx.canvas);
    if (opts.yaw !== undefined) this.rig.yaw = this.rig.yawTarget = Number(opts.yaw);
    if (opts.spin === '0') { this.rig.autoSpin = 0; this.spinBase = 0; }
    if (opts.pitch !== undefined) this.rig.pitch = this.rig.pitchTarget = Number(opts.pitch);
    else this.rig.pitch = this.rig.pitchTarget = 0.1;

    // environment + backdrop
    this.envTex = buildEnvironment(ctx.gl.renderer, studioEnvConfig(lead.accent), quality.envSize);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.55;
    const bd = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: BACKDROP_VERT,
      fragmentShader: BACKDROP_FRAG,
      uniforms: {
        cA: { value: new Color(0x04060a) },
        cB: { value: new Color(0x0a111d) },
        cHaze: { value: new Color(0x16203a).multiplyScalar(0.6) },
        cGlowA: { value: new Color(0x2d4a7a).multiplyScalar(0.55) },
        cGlowB: { value: new Color(lead.accent).multiplyScalar(0.12) },
      },
    });
    const dome = new Mesh(new SphereGeometry(40, 32, 18), bd);
    dome.renderOrder = -10;
    this.scene.add(dome);
    this.backdrop = bd;
    this.disposables.push(bd, dome.geometry);

    // turntable (kit geometry + bot shader with the lead maker's accent)
    const tgeo = this.buildTurntableGeometry();
    this.table = this.makeTable(lead.accent, lead.livery);
    const tmesh = new Mesh(tgeo, this.table.material);
    this.tableMesh = tmesh;
    tmesh.receiveShadow = true;
    tmesh.castShadow = false;
    this.turntable.add(tmesh);
    this.disposables.push(tgeo);
    this.scene.add(this.turntable);

    // floor with planar reflection
    const floorGeo = new CircleGeometry(16, 96);
    const floor = new Reflector(floorGeo, {
      color: new Color(0x05070b),
      textureWidth: Math.round(512 * (quality.tier === 'high' ? 1 : 0.75)),
      textureHeight: Math.round(512 * (quality.tier === 'high' ? 1 : 0.75)),
      clipBias: 0.003,
      shader: {
        name: 'GarageFloor',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uAccent: { value: this.accent }, uFar: { value: new Color(0x05070c).add(new Color(0x16203a).multiplyScalar(0.6)) } },
        vertexShader: FLOOR_VERT,
        fragmentShader: FLOOR_FRAG,
      },
    });
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    this.floorMat = floor.material as ShaderMaterial;
    this.scene.add(floor);
    this.disposables.push(floorGeo, floor.material as Material);

    // lights: key (shadow) + cool rim + warm kicker
    // bright liveries (ZEPHYR white) need less key light or they clip; dark ones (TALON red) get a bit more
    const pc = new Color(lead.livery.primary);
    const lum = pc.r * 0.2126 + pc.g * 0.7152 + pc.b * 0.0722;
    const keyGain = Math.min(1.1, Math.max(0.6, 1.15 - 0.62 * lum));
    this.keyLight = createKeyLight(quality, 0xfff0dc, 4.6 * keyGain, new Vector3(-0.6, 1.0, 0.9), 3.4, 11);
    this.scene.add(this.keyLight, this.keyLight.target);
    const rimA = createRimLight(lead.accent, 6.5, new Vector3(3.5, 3.2, -4.5));
    const rimB = createRimLight(0xff9a5a, 4.0, new Vector3(-4, 2.2, -3.5));
    this.rimA = rimA;
    this.rimB = rimB;
    // cool fill from the front-right keeps the shadow side of the bot readable (no shadow, one cheap directional)
    this.fill = new DirectionalLight(0x8fb4ff, 0.3);
    this.fill.position.set(4.2, 1.6, 5.2);
    this.scene.add(rimA, rimB, this.fill, this.particles.mesh);
    this.set = new StageSet(lead.accent);
    this.scene.add(this.set.group);
    setBotRim(lead.accent, 0.4);

    this.bot = assembleBot(this.build, { name: 'GARAGE' });
    this.mountBot();
    ctx.gl.setGrade(this.grade, this.tone);
    // leaving the stage (fight / arena / lab) takes the pass off the shared composer again; the fight keeps its own tier AA
    this.menuAaOff = bus.on('sceneChange', (e) => {
      if (e.to !== 'garage') this.dropMenuAa();
    });
    this.frameBot();
    if (opts.hand) this.bot.setHandPose('both', opts.hand as HandPoseName);
    if (opts.handr) this.bot.setHandPose('R', opts.handr as HandPoseName);
    if (opts.focus === 'handL' || opts.focus === 'handR') {
      // dev: close-up on a hand (pose checks)
      this.turntable.rotation.y = this.rig.yaw;
      this.scene.updateMatrixWorld(true);
      const hp = new Vector3();
      this.bot.sockets[`fist.${opts.focus === 'handL' ? 'L' : 'R'}.strike`].getWorldPosition(hp);
      this.rig.focus.copy(hp);
      this.rig.focusTarget.copy(this.rig.focus);
      this.rig.distance = this.rig.distTarget = Number(opts.dist ?? 1.1);
      this.rig.minDist = 0.4;
    } else if (opts.focus) {
      // dev: ?focus=chest|head|arms|fists|legs|core snaps the camera to that slot
      this.focusSlot(opts.focus as Slot);
      this.rig.focus.copy(this.rig.focusTarget);
      this.rig.distance = this.rig.distTarget;
    }
    if (opts.dist && !opts.focus?.startsWith('hand')) this.rig.distance = this.rig.distTarget = Number(opts.dist);
    const dmg = Number(opts.damage ?? 0);
    if (dmg > 0) {
      this.bot.setAllDamage(dmg);
      const n = Math.round(dmg * 5);
      for (const slot of ['chest', 'head', 'arms', 'legs', 'core'] as Slot[]) for (let k = 0; k < n; k++) this.bot.hitPart(slot, 'both', 0.5 + dmg * 0.5);
    }
  }

  private tableLivery!: import('../bots/data/types').Livery;
  private makeTable(accent: number, base: import('../bots/data/types').Livery): BotMaterialHandle {
    this.tableLivery = base;
    return new BotMaterialHandle({
      livery: { ...base, primary: 0x14171d, secondary: 0x1b1f27, metal: 0x6a7080, paintRough: 0.4, paintMetal: 0.75, secRough: 0.35, secMetal: 0.8, rust: 0.0, emissive: accent, emissive2: accent, glow: 1.6 },
      seed: 7,
    });
  }

  private mountBot(): void {
    this.bot.root.position.y = 0.07;
    this.turntable.add(this.bot.root);
  }

  private frameBot(): void {
    const H = this.bot.height;
    const dist = H * 2.2 + 0.7;
    this.rig.focus.set(0, H * 0.5 + 0.07, 0);
    this.rig.focusTarget.set(0, H * 0.5 + 0.07, 0);
    this.rig.distance = this.rig.distTarget = dist;
    this.rig.minDist = H * 1.2;
    this.rig.maxDist = H * 4.2;
    this.camera.position.set(0, H * 0.5 + 0.7, dist);
  }

  private buildTurntableGeometry() {
    const g = new Geo();
    // base drum + top plate + inner ring + emissive edge strip
    g.cyl(1.62, 1.7, 0.1, 128, 0.02, { p: [0, 0.05, 0], m: Mat.DARK, bevelSeg: 2 });
    g.cyl(1.5, 1.52, 0.05, 128, 0.012, { p: [0, 0.075, 0], m: Mat.PRIMARY, bevelSeg: 2 });
    g.cyl(1.42, 1.42, 0.012, 128, 0, { p: [0, 0.103, 0], m: Mat.SECONDARY });
    g.torus(1.36, 0.012, { p: [0, 0.108, 0], radial: 192, tube: 6, m: Mat.EMISSIVE });
    g.torus(0.62, 0.008, { p: [0, 0.108, 0], radial: 128, tube: 6, m: Mat.METAL });
    g.torus(1.0, 0.006, { p: [0, 0.108, 0], radial: 128, tube: 6, m: Mat.METAL });
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      g.box([0.16, 0.012, 0.03], { p: [Math.cos(a) * 1.23, 0.108, Math.sin(a) * 1.23], r: [0, -a, 0], m: k % 2 ? Mat.METAL : Mat.EMISSIVE, v: k % 2 ? Var.A : 0 }, 0.3);
    }
    g.torus(1.665, 0.016, { p: [0, 0.055, 0], radial: 192, tube: 8, m: Mat.EMISSIVE });
    return g.toGeometry();
  }

  /** Swap the build shown on the turntable (garage UI hook). */
  setBuild(build: BotBuild, keepCamera = false): void {
    this.turntable.remove(this.bot.root);
    this.bot.dispose();
    this.build = build;
    this.swap = null;
    this.bot = assembleBot(build, { name: 'GARAGE' });
    this.mountBot();
    if (!keepCamera) this.frameBot();
    else {
      this.rig.minDist = this.bot.height * 0.8;
      this.rig.maxDist = this.bot.height * 4.2;
    }
  }

  /**
   * Render a head-and-shoulders portrait of `build` (the studio backdrop and lights, a 3/4 view) into a new square canvas. The
   * turntable is left showing `build` with a bust camera, so the caller re-frames (Stage.frame) / re-sets its own build afterwards.
   */
  renderPortrait(build: BotBuild, size = 160): HTMLCanvasElement {
    const gl = this.ctx.gl;
    this.setBuild(build);
    const H = this.bot.height;
    const r = this.rig;
    const fy = H * 0.77;
    r.yaw = r.yawTarget = 0.5;
    r.pitch = r.pitchTarget = 0.03;
    r.focus.set(0, fy, 0);
    r.focusTarget.set(0, fy, 0);
    r.minDist = 0.5;
    r.distance = r.distTarget = (H * 0.68) / 2 / Math.tan(MathUtils.degToRad(15));
    this.viewShift = this.viewShiftTarget = 0;
    this.appliedShift = NaN;
    this.camera.clearViewOffset();
    this.set.setLogo(false);
    this.render(0, 0);
    gl.render(0);
    this.set.setLogo(true);
    const src = gl.canvas;
    const side = Math.min(src.width, src.height);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    out.getContext('2d')!.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, size, size);
    return out;
  }

  /** tint the studio lights and turntable with a maker accent (UI screens follow the player's / selected maker) */
  setAccent(hexColor: number): void {
    this.accent.set(hexColor);
    const c = new Color(hexColor);
    (this.backdrop.uniforms.cGlowB.value as Color).copy(c).multiplyScalar(0.12);
    this.rimA.color.copy(c);
    this.set.setAccent(hexColor);
    const old = this.table;
    this.table = this.makeTable(hexColor, this.tableLivery);
    this.tableMesh.material = this.table.material;
    old.dispose();
    setBotRim(hexColor, 0.4);
  }

  /** satisfying part swap: the new part flies in, clamps on with a spark burst and a hit-flash */
  swapPart(build: BotBuild, slot: Slot): void {
    this.setBuild(build, true);
    const items: NonNullable<GarageScene['swap']>['items'] = [];
    for (const st of this.bot.slotStates(slot)) for (const pm of st.meshes) items.push({ pm: pm.mesh as never, sign: st.side === 'L' ? 1 : st.side === 'R' ? -1 : 0 });
    this.swap = { t: 0, slot, items, fired: false };
    this.tickSwap(0);
  }

  private tickSwap(dt: number): void {
    const sw = this.swap;
    if (!sw) return;
    sw.t += dt;
    const D = 0.42;
    const u = MathUtils.clamp(sw.t / D, 0, 1);
    // ease-in (accelerate into the socket)
    const e = u * u * (3 - 2 * u);
    const k = 1 - e;
    const out = sw.slot === 'head' ? 0 : 0.5;
    for (const it of sw.items) {
      const m = it.pm.mesh ?? (it.pm as unknown as { position: Vector3; scale: Vector3 });
      m.position.set(it.sign * out * k, 0.6 * k + (sw.slot === 'legs' ? -0.1 : 0), 0.35 * k);
      const sc = 1 + 0.5 * k;
      m.scale.setScalar(sc);
    }
    if (u >= 1 && !sw.fired) {
      sw.fired = true;
      this.bot.hitPart(sw.slot, 'both', 0.55);
      const wp = new Vector3();
      const st = this.bot.slotStates(sw.slot);
      this.bot.root.updateMatrixWorld(true);
      for (const s of st) {
        const j = s.meshes[0]?.joint;
        if (!j) continue;
        j.getWorldPosition(wp);
        this.particles.sparks(wp.x, wp.y, wp.z, 0, 0.6, 0.4, 22, 3.2);
        this.particles.impactFlash(wp.x, wp.y, wp.z, 0.8, 1.6, 1.3, 0.8);
      }
      this.shake = 1;
    }
    if (u >= 1 && sw.t > D + 0.1) {
      for (const it of sw.items) {
        const m = it.pm.mesh ?? (it.pm as unknown as { position: Vector3; scale: Vector3 });
        m.position.set(0, 0, 0);
        m.scale.setScalar(1);
      }
      this.swap = null;
    }
  }

  /** two-bot "versus" staging: player left, opponent right, facing each other (no turntable) */
  setVersus(enemy: BotBuild | null, names?: [string, string]): void {
    if (this.versus) {
      this.scene.remove(this.versus.group);
      this.versus.enemy.dispose();
      this.versus = null;
      this.turntable.add(this.bot.root);
      this.bot.root.position.set(0, 0.07, 0);
      this.bot.root.rotation.set(0, 0, 0);
      this.turntable.visible = true;
      this.rig.autoSpin = 0.25;
      this.set.setVersus(null);
      this.set.setContact(null);
      this.rimA.color.set(this.accent);
      this.rimB.color.set(0xff9a5a);
    }
    if (!enemy) return;
    const grp = new Group();
    const eb = assembleBot(enemy, { name: 'RIVAL' });
    this.turntable.remove(this.bot.root);
    this.turntable.visible = false;
    this.bot.root.position.set(-1.25, 0, 0);
    this.bot.root.rotation.set(0, Math.PI / 2 - 0.4, 0);
    eb.root.position.set(1.25, 0, 0);
    eb.root.rotation.set(0, -Math.PI / 2 + 0.4, 0);
    grp.add(this.bot.root, eb.root);
    this.scene.add(grp);
    this.bot.setHandPose('both', 'fist');
    eb.setHandPose('both', 'fist');
    this.versus = { group: grp, enemy: eb };
    // corner colours: the player's side blue, the rival's amber-red; the back rim lights follow
    this.set.setContact([{ x: -1.25, z: 0, color: 0x3d8bff }, { x: 1.25, z: 0, color: 0xff6a2a }]);
    this.set.setVersus(names ? [{ name: names[0], color: 0x3d8bff }, { name: names[1], color: 0xff6a2a }] : null);
    this.rimA.color.set(0xff7a3a);
    this.rimB.color.set(0x4f8cff);
    this.rig.autoSpin = 0;
    this.rig.yaw = this.rig.yawTarget = 0;
    const H = Math.max(this.bot.height, eb.height);
    this.rig.focusTarget.set(0, H * 0.48, 0);
    this.rig.focus.copy(this.rig.focusTarget);
    this.rig.distTarget = this.rig.distance = H * 2.1 + 2.2;
    this.rig.pitchTarget = this.rig.pitch = 0.05;
  }

  /** wall wordmark strength for the current screen */
  setWallLogo(v: number): void {
    this.set.setLogoLevel(v);
  }

  /** is a versus staging active */
  get isVersus(): boolean {
    return !!this.versus;
  }

  /** return the player bot to the turntable, normal framing */
  reset(): void {
    this.setVersus(null);
    this.frameBot();
  }


  /** Smoothly zoom the camera towards a slot (garage slot tabs). */
  focusSlot(slot: Slot | null): void {
    const r = this.bot.rig;
    const H = r.height;
    const y: Record<Slot, number> = {
      head: r.pelvisY + r.coreH + r.chestH + r.headNeck + r.headH * 0.5,
      chest: r.pelvisY + r.coreH + r.chestH * 0.55,
      core: r.pelvisY + r.coreH * 0.4,
      arms: r.pelvisY + r.coreH + r.shoulderY - r.upper * 0.4,
      fists: r.pelvisY + r.coreH + r.shoulderY - r.upper * 0.2,
      legs: r.legLen * 0.5,
    };
    if (!slot) this.rig.focusOn(0, H * 0.5 + 0.07, 0, H * 2.6 + 0.4);
    else {
      // a slot tab only leans the camera towards the part: the whole bot (antenna to feet) always stays in frame
      const k: Record<Slot, number> = { head: 0.96, chest: 0.97, core: 0.97, arms: 0.97, fists: 0.93, legs: 0.96 };
      const fy = H * 0.5 + 0.07 + (y[slot] - H * 0.5) * 0.22;
      this.rig.focusOn(0, fy, 0, (H * 2.6 + 0.4) * k[slot]);
    }
  }

  /** Damage preview hook: setDamage(v) = whole bot, setDamage(v, slot, side) = one part. */
  setDamage(value: number, slot?: Slot, side: Side | 'both' = 'both'): void {
    if (!slot) this.bot.setAllDamage(value);
    else this.bot.setPartDamage(slot, side, value);
  }

  hit(slot: Slot, side: Side | 'both' = 'both', strength = 0.8): void {
    this.bot.hitPart(slot, side, strength);
  }

  setBuildSpec(spec: string | Record<string, string>): void {
    this.setBuild(parseBuild(typeof spec === 'string' ? spec : JSON.stringify(spec)));
  }

  update(dt: number): void {
    this.time += dt;
  }

  /** SMAA (LOW preset) on the stage for tiers whose fight AA is off. Idempotent; re-adds after a post-stack rebuild (tier change). */
  private ensureMenuAa(): void {
    const { gl } = this.ctx;
    const quality = gl.quality;
    if (quality.menuAa !== 'smaa' || quality.aa === 'smaa') return;
    const composer = gl.post.composer;
    if (this.menuAaPass && composer.passes.includes(this.menuAaPass)) return;
    this.menuAaPass = new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.LOW }));
    composer.addPass(this.menuAaPass);
  }

  private dropMenuAa(): void {
    const pass = this.menuAaPass;
    if (!pass) return;
    this.menuAaPass = null;
    const composer = this.ctx.gl.post.composer;
    if (composer.passes.includes(pass)) composer.removePass(pass);
    pass.dispose();
  }

  render(_alpha: number, dt: number): void {
    this.ensureMenuAa();
    this.clock += dt;
    this.set.update(dt);
    if (!this.versus && this.swayRange > 0 && this.spinBase > 0) {
      // sway around the hero yaw: ease towards the turn-around points, flip there
      let d = this.rig.yawTarget - this.heroYaw;
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(d) < 1.7) {
        if (d > this.swayRange) this.spinSign = -1;
        else if (d < -this.swayRange) this.spinSign = 1;
      }
      const ease = 0.35 + 0.65 * Math.cos(MathUtils.clamp(d / this.swayRange, -1, 1) * Math.PI * 0.5);
      this.rig.autoSpin = this.spinBase * this.spinSign * ease;
    }
    this.rig.update(dt);
    this.turntable.rotation.y = this.rig.yaw;
    // turntable: relaxed showroom pose; the versus staging keeps the fight stance
    this.bot.externalAnim = !this.versus;
    if (!this.versus) applyShowroomPose(this.bot, this.clock);
    this.bot.update(dt);
    this.versus?.enemy.update(dt);
    this.tickSwap(dt);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 5);
      this.camera.position.x += Math.sin(this.clock * 90) * 0.03 * this.shake;
      this.camera.position.y += Math.cos(this.clock * 77) * 0.025 * this.shake;
    }
    this.particles.setTime(this.clock);
    this.particles.flush();
    this.viewShift += (this.viewShiftTarget - this.viewShift) * (1 - Math.exp(-7 * dt));
    // keep the camera aspect in sync
    const { width, height } = this.ctx.gl.size;
    if (Math.abs(this.camera.aspect - width / height) > 1e-3) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    // narrower screens need a wider fov so the whole bot stays visible
    const portrait = this.camera.aspect < 1.2;
    const wantFov = portrait ? 46 : 30;
    if (this.camera.fov !== wantFov) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    if (Math.abs(this.viewShift - this.appliedShift) > 1e-4 || !Number.isFinite(this.appliedShift)) {
      this.appliedShift = this.viewShift;
      if (Math.abs(this.viewShift) < 1e-3) this.camera.clearViewOffset();
      else this.camera.setViewOffset(width, height, -this.viewShift * width, 0, width, height);
    }
    void UniformsUtils;
    void Uniform;
    void this.floorMat;
  }

  getState(): Record<string, unknown> {
    return {
      build: this.build,
      height: +this.bot.height.toFixed(3),
      mass: this.bot.mass,
      draws: this.bot.drawCalls,
      tris: Math.round(this.bot.triangles),
      yaw: +this.rig.yaw.toFixed(3),
      distance: +this.rig.distance.toFixed(2),
    };
  }

  dispose(): void {
    this.menuAaOff?.();
    this.dropMenuAa();
    this.rig.detach();
    this.particles.dispose();
    this.versus?.enemy.dispose();
    this.set.dispose();
    this.bot.dispose();
    this.table.dispose();
    this.envTex.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
