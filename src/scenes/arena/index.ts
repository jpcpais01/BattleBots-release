import {
  CircleGeometry,

  DirectionalLight,
  FogExp2,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Texture,
  Uniform,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { Bot, assembleBot } from '../../bots/assemble';
import { gameRng } from '../../core/rng';
import { parseBuild } from '../../bots/data/parts';
import type { BotBuild, Side, Slot } from '../../bots/data/types';
import { DebrisField } from '../../fx/debris';
import { FightRig, OrbitRig } from '../../render/cameraRigs';
import { arenaEnvConfig, buildEnvironment } from '../../render/environment';
import { createKeyLight, createRimLight } from '../../render/lights';
import { BotMaterialHandle, setBotRim } from '../../render/materials/botMaterial';
import type { GradeConfig } from '../../render/post';
import type { GameScene, SceneContext } from '../types';
import { createCrowd, type Crowd } from './crowd';
import { buildFloorTextures, buildScreenAtlas, type FloorTextures } from './floorTex';
import {
  createBackdropMaterial,
  createConeMaterial,
  createLedMaterial,
  createPoolMaterial,
  createScreenMaterial,
  type ArenaUniforms,
} from './shaders';
import { ARENA, buildArenaGeometry, C8 } from './structure';
import { arenaLivery, themeFor, type ArenaTheme } from './themes';

export { THEMES, THEME_IDS } from './themes';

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
  private keyLight: DirectionalLight;
  private envTex: Texture;
  private floorTex: FloorTextures;
  private atlas: Texture;
  private structMat: BotMaterialHandle;
  private crowd: Crowd;
  private geos: BufferGeometry[] = [];
  private mats: Material[] = [];
  private structTris = 0;
  private baseFov = 36;

  constructor(private ctx: SceneContext) {
    const { quality, opts } = ctx;
    this.theme = themeFor(opts.theme);
    const theme = this.theme;
    this.grade = theme.grade;
    const tex = quality.texSize;
    const aniso = Math.min(8, ctx.gl.renderer.capabilities.getMaxAnisotropy());

    // ---- lighting -----------------------------------------------------------------------------
    this.scene.fog = new FogExp2(theme.fog, theme.fogDensity);
    this.envTex = buildEnvironment(ctx.gl.renderer, arenaEnvConfig(theme.rimA, theme.rimB), quality.envSize);
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.62;
    this.keyLight = createKeyLight(quality, theme.key, theme.keyIntensity, new Vector3(-0.42, 1.0, 0.62), 5.9, 14);
    this.scene.add(this.keyLight, this.keyLight.target);
    this.scene.add(createRimLight(theme.rimA, 1.3, new Vector3(6, 4.6, -6)), createRimLight(theme.rimB, 1.2, new Vector3(-6, 3.6, 6.5)));
    setBotRim(theme.led, 0.5);

    // ---- architecture --------------------------------------------------------------------------
    const geo = buildArenaGeometry();
    this.geos.push(geo.structure, geo.led, geo.screens, geo.cones, geo.pools);
    this.structTris = (geo.structure.getIndex()!.count + geo.led.getIndex()!.count) / 3;
    this.structMat = new BotMaterialHandle({ livery: arenaLivery(theme), seed: 31 });
    const structure = new Mesh(geo.structure, this.structMat.material);
    structure.receiveShadow = true;
    structure.frustumCulled = false;
    this.scene.add(structure);

    const ledMat = createLedMaterial(theme, this.uniforms);
    const led = new Mesh(geo.led, ledMat);
    led.frustumCulled = false;
    this.scene.add(led);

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
      emissiveIntensity: 2.2,
      // explicit env so the floor reflects less than the bots (grazing-angle blue wash otherwise)
      envMap: this.envTex,
      envMapIntensity: 0.32,
    });
    const floorGeo = new CircleGeometry(Rv, 8, Math.PI / 8);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.geos.push(floorGeo);
    this.mats.push(floorMat, ledMat);

    // ---- screens, cones, pools, backdrop --------------------------------------------------------
    this.atlas = buildScreenAtlas(theme, aniso);
    const screenMat = createScreenMaterial(theme, this.uniforms, this.atlas);
    const screens = new Mesh(geo.screens, screenMat);
    screens.frustumCulled = false;
    this.scene.add(screens);
    const coneMat = createConeMaterial(theme, this.uniforms);
    const cones = new Mesh(geo.cones, coneMat);
    cones.frustumCulled = false;
    cones.renderOrder = 5;
    this.scene.add(cones);
    const poolMat = createPoolMaterial(theme, this.uniforms);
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
    this.mats.push(screenMat, coneMat, poolMat, bdMat);

    // ---- crowd ---------------------------------------------------------------------------------
    this.crowd = createCrowd(theme, this.uniforms, geo.tiers, quality.crowd);
    this.scene.add(this.crowd.mesh);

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

  /** advance environment animation (screens, LEDs, crowd, material flash decay); used by scenes that drive the bots themselves */
  tickEnv(dt: number, cheer?: number): void {
    this.uniforms.uTime.value += dt;
    this.bots[0].update(dt);
    this.bots[1].update(dt);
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

  get keyLightRef(): DirectionalLight {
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
    this.crowd.dispose();
    this.floorTex.dispose();
    this.atlas.dispose();
    this.envTex.dispose();
    this.keyLight.dispose(); // frees the shadow map render target
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
