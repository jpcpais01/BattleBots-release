import {
  CircleGeometry,

  FogExp2,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  SpotLight,
  Texture,
  Uniform,
  Color,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { Bot, assembleBot } from '../../bots/assemble';
import { gameRng } from '../../core/rng';
import { parseBuild } from '../../bots/data/parts';
import type { BotBuild, Side, Slot } from '../../bots/data/types';
import { ContactShadows } from '../../fx/contactShadow';
import { DebrisField } from '../../fx/debris';
import { FightRig, OrbitRig } from '../../render/cameraRigs';
import { arenaEnvConfig, buildEnvironment } from '../../render/environment';
import { createKeySpot, createRimSpot } from '../../render/lights';
import { BotMaterialHandle, setBotRim } from '../../render/materials/botMaterial';
import type { GradeConfig } from '../../render/post';
import type { GameScene, SceneContext } from '../types';
import { createCrowd, type Crowd, type CrowdCue } from './crowd';
import { createMotes, type Motes } from './motes';
import { createSandDrifts, type Drifts } from './drifts';
import { createHaze, type Haze } from './haze';
import { buildFloorTextures, type FloorTextures } from './floorTex';
import { MatchCard, buildScreenAtlas2, buildSponsorStrip, type ScreenInfo } from './signage';
import {
  createBackdropMaterial,
  createBarrierMaterial,
  createConeMaterial,
  createRibbonMaterial,
  createLedMaterial,
  createPoolMaterial,
  createScreenMaterial,
  type ArenaUniforms,
} from './shaders';
import { ARENA, buildArenaGeometry, C8, T8 } from './structure';
import { buildThemeProps, type ThemeProps } from './props';
import { buildWallCard } from './wallcard';
import { createRingMaterial, type RingMaterial } from './ringMaterial';
import { arenaLivery, themeFor, washOf, type ArenaTheme } from './themes';

export { THEMES, THEME_IDS } from './themes';

/**
 * Analytic planar reflection of the ring wall on the polished floor: trace the mirrored view ray against the eight wall planes
 * and shade the hit by its height (LED rail, sponsor ribbon, seam LED, padding, energy barrier). Cheap and always sharp where
 * the floor is polished, blurred by the roughness map where it is worn.
 */
const FLOOR_REFLECT_FN = /* glsl */ `
vec3 floorReflection(vec3 V, vec3 P, float rough){
  vec3 R = vec3(V.x, -V.y, V.z);
  float hit = 1e9; float kBest = 0.0;
  for (int k = 0; k < 8; k++) {
    float th = float(k) * 0.7853982;
    vec2 n = vec2(cos(th), sin(th));
    float dn = dot(R.xz, n);
    if (dn > 1e-4) { float tt = (uWallA - dot(P.xz, n)) / dn; if (tt > 0.0 && tt < hit) { hit = tt; kBest = float(k); } }
  }
  if (hit > 1e8) return vec3(0.0);
  float hy = R.y * hit;
  float soft = 0.035 + rough * 0.22;
  float ang = atan(P.z + R.z * hit, P.x + R.x * hit) * 0.15915494;
  float ph = 0.5 + 0.5 * cos(6.2831853 * (ang * 12.0 - uTime * 0.55));
  vec3 railC = mix(uRA, uRB, smoothstep(0.55, 1.0, ph)) * (0.25 + 0.75 * pow(1.0 - ph, 3.0));
  vec3 c = vec3(0.0);
  c += railC * 1.6 * exp(-(((hy - 1.093) / soft)*((hy - 1.093) / soft)));
  c += mix(uRA, uRB, 0.5) * 1.6 * exp(-(((hy - 0.54) / soft)*((hy - 0.54) / soft)));
  c += mix(uRA, vec3(1.0), 0.55) * 0.3 * smoothstep(0.52 - soft, 0.52 + soft, hy) * smoothstep(0.9 + soft, 0.9 - soft, hy);
  c += uRWall * 0.08 * smoothstep(0.16, 0.2, hy) * smoothstep(0.52, 0.45, hy);
  c += mix(uRA, uRB, 0.5) * 0.22 * smoothstep(1.1, 1.2, hy) * smoothstep(2.4, 2.1, hy);
  c += uRScr * 0.05 * smoothstep(2.3, 3.0, hy);
  float fres = 0.05 + 0.95 * pow(1.0 - clamp(V.y * -1.0, 0.0, 1.0), 4.0);
  float vis = (1.0 - smoothstep(0.35, 0.95, rough)) * fres;
  return c * vis * 0.9;
}
`;

/** luminous intensity (cd) of the key spot (about 12.6 m above the ring) and of the rim spots */
const KEY_CD = 650;
const RIM_CD = 250;
/** themes colour the rim only a little: the bots must keep reading as themselves under neon / ice grading */
const softRim = (c: number): number => new Color(c).lerp(new Color(0xffffff), 0.5).getHex();

/** Distance of each fighter from the ring centre at the start of a bout. */
const START_X = 1.55;

/**
 * The fight arena (DESIGN §8.1): octagon ring with padded walls and LED strips, textured worn floor, truss with
 * spotlight cones, animated screens, instanced crowd, haze. Two bots face each other in fight stance under one
 * tight shadow-casting key light. Everything is merged by material: ~10 draw calls of environment.
 */
export class ArenaScene implements GameScene {
  readonly id = 'arena';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 16 / 9, 0.1, 140);
  readonly grade: GradeConfig;
  readonly tone: 'agx' | 'aces' = 'aces';
  readonly theme: ArenaTheme;
  readonly orbit: OrbitRig;
  readonly fight: FightRig;
  readonly bots: [Bot, Bot];
  readonly builds: [BotBuild, BotBuild];

  readonly debris = new DebrisField(0.02);
  private uniforms: ArenaUniforms = { uTime: new Uniform(0) };
  private useFightCam: boolean;
  private keyLight: SpotLight;
  private envTex: Texture;
  private floorTex: FloorTextures;
  private atlas: Texture;
  private strip: Texture;
  private card: MatchCard;
  private structMat: BotMaterialHandle;
  private ringMat: RingMaterial;
  /** meshes the camera must never look through (padded wall, posts, trim); used by the occlusion tools */
  private solids: Mesh[] = [];
  private ray = new Raycaster();
  private crowd: Crowd;
  private motes: Motes | null = null;
  private drifts: Drifts | null = null;
  private haze: Haze | null = null;
  private props: ThemeProps | null = null;
  private wallCard: { mesh: Mesh; dispose(): void } | null = null;
  private contact = new ContactShadows();
  private _cp = new Vector3();
  private geos: BufferGeometry[] = [];
  private mats: Material[] = [];
  private structTris = 0;
  private baseFov = 36;

  constructor(private ctx: SceneContext) {
    const { quality, opts } = ctx;
    this.theme = themeFor(opts.theme);
    const theme = this.theme;
    // the low tier has a smaller PMREM, no haze / motes, fewer bloom mips and torso-only shadows, so it reads darker than high at equal values:
    // a lifted grade (exposure + shadow lift) brings its overall exposure back up for free (same post pass, only uniform values change)
    const low = quality.tier === 'low';
    this.grade = low ? { ...theme.grade, exposure: theme.grade.exposure * 1.06, lift: theme.grade.lift + 0.04 } : theme.grade;
    const tex = quality.texSize;
    const aniso = Math.min(8, ctx.gl.renderer.capabilities.getMaxAnisotropy());

    // ---- lighting -----------------------------------------------------------------------------
    this.scene.fog = new FogExp2(theme.fog, theme.fogDensity);
    this.envTex = buildEnvironment(ctx.gl.renderer, arenaEnvConfig(softRim(theme.rimA), softRim(theme.rimB)), quality.envSize);
    this.scene.environment = this.envTex;
    // bots get the full environment (clean reflections of the overhead rig); the venue architecture only a trace of it (set below)
    this.scene.environmentIntensity = low ? 0.9 : theme.id === 'neon' || theme.id === 'canal' ? 0.6 : 0.65;
    // the TV key rig: one hard shadow-casting spot over the ring + two coloured rim spots behind the fighters.
    // The cones are fit to the ring and die out (distance + penumbra) before the stands: the venue stays dark.
    const centre = new Vector3(0, 0.5, 0);
    this.keyLight = createKeySpot(quality, theme.key, KEY_CD * theme.keyIntensity * (low ? 1.1 : 1), new Vector3(-1.6, 11.6, 4.2), centre, 0.5, 0.62);
    this.scene.add(this.keyLight, this.keyLight.target);
    this.scene.add(
      createRimSpot(softRim(theme.rimA), RIM_CD, new Vector3(6.0, 6.4, -6.0), new Vector3(-0.5, 1.3, 0.5), 0.36, 13),
      createRimSpot(softRim(theme.rimB), RIM_CD * 0.8, new Vector3(-6.4, 5.6, -4.6), new Vector3(0.5, 1.3, 0.3), 0.34, 13),
    );
    setBotRim(new Color(washOf(theme)).lerp(new Color(0xffffff), 0.6).getHex(), 0.18);

    // ---- architecture --------------------------------------------------------------------------
    const geo = buildArenaGeometry(theme);
    this.geos.push(geo.structure, geo.ring, geo.led, geo.screens, geo.cones, geo.pools, geo.ribbons, geo.barrier);
    this.structTris = (geo.structure.getIndex()!.count + geo.ring.getIndex()!.count + geo.led.getIndex()!.count) / 3;
    this.structMat = new BotMaterialHandle({ livery: arenaLivery(theme), seed: 31 });
    this.structMat.material.envMap = this.envTex;
    this.structMat.material.envMapIntensity = 0.28;
    const structure = new Mesh(geo.structure, this.structMat.material);
    structure.receiveShadow = true;
    structure.frustumCulled = false;
    this.scene.add(structure);
    this.solids.push(structure);
    // the ring: padded wall, corner pads, quilted apron skirt, steel frame (own procedural material)
    this.ringMat = createRingMaterial(theme, this.envTex, ARENA.wallA + ARENA.wallT / 2, ARENA.platA, T8, quality.tier === 'low');
    const ring = new Mesh(geo.ring, this.ringMat.material);
    ring.receiveShadow = true;
    ring.frustumCulled = false;
    this.scene.add(ring);
    this.solids.push(ring);

    const ledMat = createLedMaterial(theme, this.uniforms);
    const led = new Mesh(geo.led, ledMat);
    led.frustumCulled = false;
    this.scene.add(led);
    this.solids.push(led);

    // ---- floor (textured octagon) --------------------------------------------------------------
    const Rv = ARENA.floorA / C8;
    this.floorTex = buildFloorTextures(theme, tex, Rv, aniso);
    const floorMat = new MeshStandardMaterial({
      map: this.floorTex.albedo,
      roughnessMap: this.floorTex.rough,
      roughness: 1,
      metalness: 0.22,
      emissive: 0xffffff,
      emissiveMap: this.floorTex.emissive,
      emissiveIntensity: 0.55,
      color: 0x808080,
      // explicit env so the floor reflects less than the bots (grazing-angle blue wash otherwise)
      envMap: this.envTex,
      envMapIntensity: 0.32,
    });
    floorMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.uniforms.uRA = new Uniform(new Color(washOf(theme)));
      sh.uniforms.uRB = new Uniform(new Color(theme.led2));
      sh.uniforms.uRWall = new Uniform(new Color(theme.wall));
      sh.uniforms.uRScr = new Uniform(new Color(theme.screenB));
      sh.uniforms.uWallA = new Uniform(ARENA.wallA);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFW = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFW; uniform float uTime; uniform float uWallA; uniform vec3 uRA; uniform vec3 uRB; uniform vec3 uRWall; uniform vec3 uRScr;' + FLOOR_REFLECT_FN)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += floorReflection(normalize(vFW - cameraPosition), vFW, roughnessFactor);');
    };
    const floorGeo = new CircleGeometry(Rv, 8, Math.PI / 8);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.geos.push(floorGeo);
    this.mats.push(floorMat, ledMat);

    // ---- screens, cones, pools, backdrop --------------------------------------------------------
    this.atlas = buildScreenAtlas2(theme, aniso);
    this.card = new MatchCard(theme, aniso);
    const screenMat = createScreenMaterial(theme, this.uniforms, this.atlas, this.card.texture);
    const screens = new Mesh(geo.screens, screenMat);
    screens.frustumCulled = false;
    this.scene.add(screens);
    const coneMat = createConeMaterial(theme, this.uniforms);
    const beamsN = quality.beams ? (quality.tier === 'high' ? geo.beamCount : quality.tier === 'med' ? 8 : 4) : 0;
    geo.cones.setDrawRange(0, beamsN * geo.coneIndexPerBeam);
    const cones = new Mesh(geo.cones, coneMat);
    cones.frustumCulled = false;
    cones.renderOrder = 5;
    this.scene.add(cones);
    if (quality.haze && quality.beams) {
      this.haze = createHaze(theme, this.uniforms, geo.spots, quality.tier === 'high');
      this.haze.setBeams(Math.min(beamsN, 12));
      this.scene.add(this.haze.mesh);
    }
    const poolMat = createPoolMaterial(theme, this.uniforms);
    geo.pools.setDrawRange(0, geo.poolIndexCount(beamsN));
    const pools = new Mesh(geo.pools, poolMat);
    pools.frustumCulled = false;
    pools.renderOrder = 4;
    this.scene.add(pools);
    const bdMat = createBackdropMaterial(theme, this.uniforms);
    const bdGeo = new SphereGeometry(60, 32, 18);
    const dome = new Mesh(bdGeo, bdMat);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.scene.add(dome);
    this.geos.push(bdGeo);
    // sponsor LED ribbons + the faint hex energy barrier above the ring walls
    this.strip = buildSponsorStrip(theme, aniso);
    const ribbonMat = createRibbonMaterial(theme, this.uniforms, this.strip);
    const ribbons = new Mesh(geo.ribbons, ribbonMat);
    ribbons.frustumCulled = false;
    this.scene.add(ribbons);
    const barrierMat = createBarrierMaterial(theme, this.uniforms);
    const barrier = new Mesh(geo.barrier, barrierMat);
    barrier.frustumCulled = false;
    barrier.renderOrder = 6;
    this.scene.add(barrier);
    this.mats.push(screenMat, coneMat, poolMat, bdMat, ribbonMat, barrierMat);
    // Sandstorm: sand drifted against the apron and barrier (one merged mesh, kept on every tier)
    if (theme.id === 'sandstorm') {
      this.drifts = createSandDrifts(theme, this.uniforms);
      this.scene.add(this.drifts.mesh);
    }

    // ---- theme set dressing: back-wall backdrop card + ceiling / stands props (<= 4 extra draw calls) ----------------------------------
    this.wallCard = buildWallCard(theme, this.uniforms);
    this.scene.add(this.wallCard.mesh);
    this.props = buildThemeProps(theme, quality.tier === 'low');
    for (const o of this.props.objects) this.scene.add(o);

    // ---- crowd ---------------------------------------------------------------------------------
    const nearBudget = quality.tier === 'high' ? 175 : quality.tier === 'med' ? 130 : 86;
    this.crowd = createCrowd(theme, this.uniforms, geo.tiers, quality.crowd, nearBudget);
    for (const m of this.crowd.meshes) this.scene.add(m);

    // dust drifting through the key light (a lot of the 'expensive' look of a TV arena for one draw call)
    const sandy = theme.id === 'sandstorm';
    const moteN = quality.tier === 'high' ? (sandy ? 760 : 520) : quality.tier === 'med' ? (sandy ? 440 : 300) : 0;
    if (moteN > 0) {
      this.motes = createMotes(this.uniforms, moteN, this.keyLight.position, this.keyLight.target.position, 0.5, sandy);
      this.scene.add(this.motes.points);
    }
    this.scene.add(this.contact.mesh);

    // ---- fighters ------------------------------------------------------------------------------
    const aSpec = opts.a ?? 'kodiak';
    const bSpec = opts.b ?? 'zephyr';
    this.builds = [parseBuild(aSpec, 'kodiak'), parseBuild(bSpec, 'zephyr')];
    const a = assembleBot(this.builds[0], { name: 'RED' });
    const b = assembleBot(this.builds[1], { name: 'BLUE' });
    this.bots = [a, b];
    a.root.position.set(-START_X, 0, 0);
    a.root.rotation.y = Math.PI / 2;
    b.root.position.set(START_X, 0, 0);
    b.root.rotation.y = -Math.PI / 2;
    this.scene.add(a.root, b.root);
    const dmg = Number(opts.damage ?? 0);
    if (dmg > 0) this.setDamage(dmg);

    // ---- cameras -------------------------------------------------------------------------------
    this.orbit = new OrbitRig(this.camera);
    this.orbit.radius = Number(opts.radius ?? 8.3);
    this.orbit.height = Number(opts.height ?? 1.55);
    this.orbit.angle = Number(opts.angle ?? 0.62);
    this.orbit.speed = opts.orbit !== undefined ? Number(opts.orbit) : 0.18;
    this.orbit.lookAt.set(0, 1.45, 0);
    this.fight = new FightRig(this.camera);
    this.useFightCam = opts.cam === 'fight';
    ctx.gl.setGrade(this.grade, this.tone);
    this.orbit.update(0);
  }

  /** Damage preview hook: setDamage(v) = both bots; setDamage(v, slot, side) = one part on both bots. */
  setDamage(value: number, slot?: Slot, side: Side | 'both' = 'both', which: 0 | 1 | 'both' = 'both'): void {
    const list = which === 'both' ? this.bots : [this.bots[which]];
    for (const bot of list) {
      if (!slot) {
        bot.setAllDamage(value);
        bot.clearHits();
        const n = Math.round(value * 5);
        for (const s of ['chest', 'head', 'arms', 'legs', 'core'] as Slot[]) for (let k = 0; k < n; k++) bot.hitPart(s, 'both', 0.5 + value * 0.5);
      } else bot.setPartDamage(slot, side, value);
    }
  }

  hit(slot: Slot, side: Side | 'both' = 'both', strength = 0.8): void {
    for (const bot of this.bots) bot.hitPart(slot, side, strength);
  }

  /**
   * Knock a part off one fighter (dev hook / M2 combat): it tumbles away from the opponent and lies on the
   * floor with its damage state intact. Returns false for non-detachable parts.
   */
  detach(slot: Slot, side: Side = 'C', which: 0 | 1 = 1): boolean {
    const bot = this.bots[which];
    const holder = bot.detachPart(slot, side, this.scene);
    if (!holder) return false;
    const away = which === 1 ? 1 : -1;
    const radius = slot === 'head' ? 0.2 : slot === 'fists' ? 0.1 : slot === 'legs' ? 0.15 : 0.13;
    this.debris.add(holder, {
      vel: new Vector3(away * gameRng.range(1.2, 2.0), gameRng.range(2.6, 3.6), gameRng.range(-0.7, 0.7)),
      spin: new Vector3(gameRng.range(-4.5, 4.5), gameRng.range(-3, 3), gameRng.range(-4.5, 4.5)),
      radius,
      limb: slot === 'arms' || slot === 'legs',
    });
    return true;
  }

  setCheer(v: number): void {
    this.crowd.setCheer(v);
  }

  /** feed the big screens' match card (names, makers, health, round); redrawn at most 4x a second */
  setScreenInfo(info: ScreenInfo): void {
    this.card.set(info);
  }

  /** one-shot crowd reaction driven by fight events (gasp, camera flashes, the wave) */
  crowdCue(kind: CrowdCue, strength = 1): void {
    this.crowd.cue(kind, strength);
  }

  /** Swap one fighter (dev hook: `__bb.setBuild({a:'talon'})` or a build spec string for bot A). */
  setBuildSpec(spec: string | Record<string, string>): void {
    const idx = typeof spec === 'object' && spec.b !== undefined ? 1 : 0;
    const raw = typeof spec === 'string' ? spec : (spec.a ?? spec.b ?? JSON.stringify(spec));
    const old = this.bots[idx];
    const build = parseBuild(raw);
    const bot = assembleBot(build, { name: idx ? 'BLUE' : 'RED' });
    bot.root.position.copy(old.root.position);
    bot.root.rotation.copy(old.root.rotation);
    this.scene.remove(old.root);
    old.dispose();
    this.bots[idx] = bot;
    this.builds[idx] = build;
    this.scene.add(bot.root);
  }

  update(dt: number): void {
    // fixed-step simulation; combat arrives with M2, for now only debris physics
    this.debris.update(dt);
  }

  /** soft AO blobs under both fighters (feet + hips), fading as a foot lifts */
  private updateContact(): void {
    const c = this.contact;
    c.begin();
    const p = this._cp;
    for (const bot of this.bots) {
      const J = bot.joints;
      for (const f of [J.foot.L, J.foot.R]) {
        f.getWorldPosition(p);
        c.add(p.x, p.z, 0.3, Math.max(0, p.y - 0.08), 0.5, bot.root.rotation.y, 1.25);
      }
      bot.root.getWorldPosition(p);
      c.add(p.x, p.z, 0.62, 0, 0.3, bot.root.rotation.y, 1.0);
    }
    c.end();
  }

  /** advance environment animation (screens, LEDs, crowd, material flash decay); used by scenes that drive the bots themselves */
  tickEnv(dt: number, cheer?: number): void {
    this.uniforms.uTime.value += dt;
    this.bots[0].update(dt);
    this.bots[1].update(dt);
    this.updateContact();
    this.crowd.update(dt);
    this.card.update(dt);
    this.motes?.setViewHeight(this.ctx.gl.size.height * this.ctx.gl.pixelRatio);
    this.crowd.setFx(this.ctx.gl.fxLevel);
    this.crowd.setCheer(cheer ?? 0.2 + 0.18 * Math.sin(this.uniforms.uTime.value * 0.23));
  }

  /** keep the camera aspect / fov in sync with the canvas (portrait widens the view) */
  fitCamera(): void {
    const { width, height } = this.ctx.gl.size;
    const aspect = width / height;
    if (Math.abs(this.camera.aspect - aspect) > 1e-3) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Dev / test hook (tools/camcheck.mjs): true when the architecture's triangles (not the see-through barrier) lie between two points.
   * The camera director has its own analytic occlusion model; this checks it against the real meshes.
   */
  debugRayBlocked(ox: number, oy: number, oz: number, tx: number, ty: number, tz: number): boolean {
    const r = this.ray;
    r.ray.origin.set(ox, oy, oz);
    r.ray.direction.set(tx - ox, ty - oy, tz - oz);
    const d = r.ray.direction.length();
    if (d < 1e-4) return false;
    r.ray.direction.multiplyScalar(1 / d);
    r.near = 0.02;
    r.far = Math.max(0.05, d - 0.05);
    return r.intersectObjects(this.solids, false).length > 0;
  }

  get keyLightRef(): SpotLight {
    return this.keyLight;
  }

  render(_alpha: number, dt: number): void {
    this.uniforms.uTime.value += dt;
    const [a, b] = this.bots;
    a.update(dt);
    b.update(dt);

    const { width, height } = this.ctx.gl.size;
    const aspect = width / height;
    if (Math.abs(this.camera.aspect - aspect) > 1e-3) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    // portrait / narrow: widen the view so both fighters stay in frame
    const wantFov = aspect < 1.2 ? 56 : this.baseFov;
    if (this.camera.fov !== wantFov) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    if (this.useFightCam) this.fight.update(dt, a.root.position, b.root.position);
    else this.orbit.update(dt);
    // crowd mood follows a slow swell
    this.updateContact();
    this.crowd.update(dt);
    this.card.update(dt);
    this.motes?.setViewHeight(this.ctx.gl.size.height * this.ctx.gl.pixelRatio);
    this.crowd.setFx(this.ctx.gl.fxLevel);
    if (this.haze) this.haze.mesh.visible = this.ctx.gl.fxLevel < 2;
    this.crowd.setCheer(0.2 + 0.18 * Math.sin(this.uniforms.uTime.value * 0.23));
  }

  getState(): Record<string, unknown> {
    const [a, b] = this.bots;
    return {
      theme: this.theme.id,
      bots: [
        { name: a.name, build: this.builds[0], height: +a.height.toFixed(2), mass: a.mass, draws: a.drawCalls, tris: Math.round(a.triangles) },
        { name: b.name, build: this.builds[1], height: +b.height.toFixed(2), mass: b.mass, draws: b.drawCalls, tris: Math.round(b.triangles) },
      ],
      crowd: this.crowd.count,
      crowdTris: Math.round(this.crowd.triangles),
      envTris: Math.round(this.structTris),
      orbitAngle: +this.orbit.angle.toFixed(3),
    };
  }

  dispose(): void {
    for (const b of this.bots) b.dispose();
    this.structMat.dispose();
    this.ringMat.dispose();
    this.crowd.dispose();
    this.motes?.dispose();
    this.drifts?.dispose();
    this.haze?.dispose();
    this.props?.dispose();
    this.wallCard?.dispose();
    this.contact.dispose();
    this.floorTex.dispose();
    this.atlas.dispose();
    this.strip.dispose();
    this.card.dispose();
    this.envTex.dispose();
    this.keyLight.dispose(); // frees the shadow map render target
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
