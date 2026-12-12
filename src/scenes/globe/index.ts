import {
  AdditiveBlending,
  BackSide,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { CUPS } from '../../meta/cups';
import type { GradeConfig } from '../../render/post';
import type { GameScene, SceneContext } from '../types';
import { bakeEarth, moonTexture, type EarthTextures } from './earthTex';
import {
  ARC_FRAG, ARC_VERT, ATMO_FRAG, ATMO_VERT, CLOUD_FRAG, EARTH_FRAG, EARTH_VERT, MOON_FRAG, MOON_VERT, PIN_FRAG, PIN_VERT, SKY_FRAG, SKY_VERT,
} from './shaders';

export type CupVis = 'locked' | 'open' | 'done';

const dirOf = (lat: number, lon: number, r = 1): Vector3 => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return new Vector3(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
};

const DIST_MIN = 3.2;
const DIST_MAX = 6.6;
const DIST_DEFAULT = 4.6;

interface Pin {
  id: string;
  group: Group;
  /** the glowing head of the pin (project() and labels use its position) */
  core: Mesh;
  disc: Mesh;
  beam: Mesh;
  discMat: ShaderMaterial;
  beamMat: ShaderMaterial;
  headMat: MeshBasicMaterial;
  /** numbered badge on top of the beam (cup number in the cup's colour) */
  badge: Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: CanvasTexture;
  num: number;
  vis: CupVis;
  accent: Color;
  lat: number;
  lon: number;
  onGlobe: boolean;
  scale: number;
}

interface Arc {
  mesh: Mesh;
  mat: ShaderMaterial;
  a: string;
  b: string;
}

/**
 * World-map globe: a baked, stylised-but-real Earth (Natural Earth coastlines embedded in the source, biomes, mountains,
 * ocean with sun glint, drifting clouds with shadows, night-side city lights, atmosphere scattering), a starfield, glowing cup
 * pins at their real latitude / longitude, animated route arcs and a lunar orbit stop. Drag to spin (inertia), pinch / wheel to zoom.
 */
export class GlobeScene implements GameScene {
  readonly id = 'globe';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(32, 16 / 9, 0.1, 100);
  readonly grade: GradeConfig = { shadowTint: [0.93, 0.98, 1.1], highTint: [1.02, 1.01, 1.0], saturation: 1.12, contrast: 1.12, exposure: 1.0, lift: 0.5 };
  readonly tone = 'aces' as const;
  /** globe pose */
  yaw = 0;
  pitch = 0.3;
  yawT = 0;
  pitchT = 0.3;
  viewShift = 0;
  viewShiftTarget = 0;
  autoSpin = 0.05;
  /** true while a DOM overlay draws the numbered pin badges + labels (the map screen): the 3D head and badge sprite hide so each cup has one marker, not two */
  domMarkers = false;
  /** camera distance (zoom) */
  dist = DIST_DEFAULT;
  distT = DIST_DEFAULT;
  private globe = new Group();
  private pins: Pin[] = [];
  private arcs: Arc[] = [];
  private moon = new Group();
  private time = 0;
  private idle = 0;
  private velYaw = 0;
  private velPitch = 0;
  private dragging = false;
  private pointer = new Map<number, { x: number; y: number }>();
  private pinchD = 0;
  private disposables: Array<{ dispose(): void }> = [];
  private earth: EarthTextures;
  private earthMat: ShaderMaterial;
  private cloudMat: ShaderMaterial;
  private atmoMat: ShaderMaterial;
  private skyMat: ShaderMaterial;
  private moonMat: ShaderMaterial;
  private orbitMat!: ShaderMaterial;
  private lastShift = NaN;
  private lastDrop = NaN;
  private lastSize = '';
  private tmp = new Vector3();
  private tmp2 = new Vector3();
  private tq = new Quaternion();
  private focusId = '';
  /** sun direction in view / world space: upper left, in front, so the terminator sweeps the right-hand limb */
  private sunW = new Vector3(-0.62, 0.34, 0.71).normalize();
  /** ms spent baking the Earth maps at construction (debug) */
  readonly bakeMs: number;

  constructor(private ctx: SceneContext) {
    this.camera.position.set(0, 0, this.dist);
    this.scene.background = new Color(0x02030a);
    const gl = ctx.gl.renderer;
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());

    // ---- sky ---------------------------------------------------------------------------------
    this.skyMat = new ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: { uTime: { value: 0 } }, side: BackSide, depthWrite: false, depthTest: false });
    const skyGeo = new SphereGeometry(30, 24, 16);
    const sky = new Mesh(skyGeo, this.skyMat);
    sky.renderOrder = -20;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.disposables.push(skyGeo, this.skyMat);

    // ---- Earth -------------------------------------------------------------------------------
    const t0 = performance.now();
    const texSize = ctx.quality.tier === 'low' ? 1024 : 2048;
    this.earth = bakeEarth(gl, texSize, aniso);
    this.bakeMs = performance.now() - t0;
    this.earthMat = new ShaderMaterial({
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
      uniforms: {
        tSurf: { value: this.earth.surface }, tAux: { value: this.earth.aux }, tCloud: { value: this.earth.cloud },
        uSunV: { value: this.sunW.clone() }, uSunO: { value: this.sunW.clone() }, uTime: { value: 0 }, uCloudU: { value: 0 },
      },
    });
    const seg = ctx.quality.tier === 'low' ? 96 : 160;
    const geo = new SphereGeometry(1, seg, seg >> 1);
    this.globe.add(new Mesh(geo, this.earthMat));
    this.cloudMat = new ShaderMaterial({
      vertexShader: EARTH_VERT,
      fragmentShader: CLOUD_FRAG,
      uniforms: { tCloud: { value: this.earth.cloud }, uSunV: { value: this.sunW.clone() }, uSunO: { value: this.sunW.clone() }, uCloudU: { value: 0 } },
      transparent: true,
      depthWrite: false,
    });
    const cloudGeo = new SphereGeometry(1.012, seg >> 1, seg >> 2);
    const clouds = new Mesh(cloudGeo, this.cloudMat);
    clouds.renderOrder = 2;
    this.globe.add(clouds);
    this.scene.add(this.globe);
    this.atmoMat = new ShaderMaterial({
      vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, uniforms: { uSunW: { value: this.sunW.clone() }, uOuter: { value: 1.13 } },
      side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
    });
    const atmoGeo = new SphereGeometry(1.13, 96, 48);
    const atmo = new Mesh(atmoGeo, this.atmoMat);
    atmo.renderOrder = 3;
    this.scene.add(atmo);
    this.disposables.push(geo, cloudGeo, atmoGeo, this.earthMat, this.cloudMat, this.atmoMat, { dispose: () => this.earth.dispose() });

    // ---- pins --------------------------------------------------------------------------------
    const discGeo = new CircleGeometry(0.092, 48);
    const beamGeo = new CylinderGeometry(0.004, 0.011, 0.3, 10, 1, true);
    beamGeo.translate(0, 0.15, 0);
    const headGeo = new OctahedronGeometry(0.02, 0);
    this.disposables.push(discGeo, beamGeo, headGeo);
    const pinMat = (mode: number): ShaderMaterial =>
      new ShaderMaterial({
        vertexShader: PIN_VERT, fragmentShader: PIN_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, side: mode === 1 ? DoubleSide : FrontSide,
        uniforms: { uCol: { value: new Color(1, 1, 1) }, uMode: { value: mode }, uPulse: { value: 0 }, uAlpha: { value: 1 } },
      });
    for (const cup of CUPS) {
      const g = new Group();
      const accent = new Color(cup.accent);
      const discMat = pinMat(0);
      const beamMat = pinMat(1);
      const headMat = new MeshBasicMaterial({ color: accent.clone().multiplyScalar(2.6), toneMapped: false });
      const disc = new Mesh(discGeo, discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.003;
      const beam = new Mesh(beamGeo, beamMat);
      const core = new Mesh(headGeo, headMat);
      core.position.y = 0.28;
      core.scale.set(0.8, 1.3, 0.8);
      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = badgeCanvas.height = 128;
      const badgeTex = new CanvasTexture(badgeCanvas);
      badgeTex.colorSpace = SRGBColorSpace;
      const badgeMat = new SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false, toneMapped: false });
      const badge = new Sprite(badgeMat);
      badge.scale.set(0.125, 0.125, 1);
      badge.position.y = 0.34;
      badge.renderOrder = 6;
      g.add(disc, beam, core, badge);
      this.disposables.push(badgeMat, badgeTex);
      const onGlobe = cup.lat !== null && cup.lon !== null;
      if (onGlobe) {
        const p = dirOf(cup.lat!, cup.lon!);
        g.position.copy(p);
        g.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), p.clone().normalize());
        this.globe.add(g);
      } else this.moon.add(g);
      this.pins.push({ id: cup.id, group: g, core, disc, beam, discMat, beamMat, headMat, badge, badgeCanvas, badgeTex, num: cup.index + 1, vis: 'locked', accent, lat: cup.lat ?? 0, lon: cup.lon ?? 0, onGlobe, scale: 1 });
      this.disposables.push(discMat, beamMat, headMat);
    }

    // ---- the Orbital Championship: a lit moon with its own pin
    const moonTex = moonTexture();
    this.moonMat = new ShaderMaterial({ vertexShader: MOON_VERT, fragmentShader: MOON_FRAG, uniforms: { tMoon: { value: moonTex }, uSunV: { value: this.sunW.clone() } } });
    const moonGeo = new SphereGeometry(0.19, 48, 32);
    this.moon.add(new Mesh(moonGeo, this.moonMat));
    const moonPin = this.pins.find((p) => p.id === 'orbital')!;
    moonPin.group.position.set(0, 0.19, 0);
    this.moon.position.set(1.5, 0.52, 0.3);
    this.scene.add(this.moon);
    this.disposables.push(moonGeo, this.moonMat, moonTex);

    // ---- route arcs between the globe cups
    const globePins = this.pins.filter((p) => p.onGlobe);
    for (let i = 0; i < globePins.length - 1; i++) {
      const a = globePins[i], b = globePins[i + 1];
      const pa = dirOf(a.lat, a.lon), pb = dirOf(b.lat, b.lon);
      const ang = pa.angleTo(pb);
      const pts: Vector3[] = [];
      for (let k = 0; k <= 24; k++) {
        const t = k / 24;
        pts.push(new Vector3().copy(pa).lerp(pb, t).normalize().multiplyScalar(1.004 + Math.sin(Math.PI * t) * ang * 0.07));
      }
      const tg = new TubeGeometry(new CatmullRomCurve3(pts), 72, 0.0032, 5, false);
      const mat = new ShaderMaterial({
        vertexShader: ARC_VERT, fragmentShader: ARC_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { uCol: { value: new Color(0.3, 0.65, 1.5) }, uTime: { value: 0 }, uDone: { value: 0 }, uAlpha: { value: 0.35 } },
      });
      const mesh = new Mesh(tg, mat);
      this.globe.add(mesh);
      this.arcs.push({ mesh, mat, a: a.id, b: b.id });
      this.disposables.push(tg, mat);
    }
    // the lunar orbit: a faint dashed ring through the moon
    {
      const mp = this.moon.position.clone();
      const R = mp.length();
      const nrm = new Vector3().crossVectors(mp, new Vector3(0.25, 1, -0.35)).normalize();
      const og = new TorusGeometry(R, 0.0022, 5, 220);
      const om = new ShaderMaterial({
        vertexShader: ARC_VERT, fragmentShader: ARC_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false,
        uniforms: { uCol: { value: new Color(0.55, 0.45, 1.4) }, uTime: { value: 0 }, uDone: { value: 0 }, uAlpha: { value: 0.22 } },
      });
      const orbit = new Mesh(og, om);
      orbit.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), nrm);
      orbit.renderOrder = 4;
      this.scene.add(orbit);
      this.orbitMat = om;
      this.disposables.push(og, om);
    }
    for (const p of this.pins) this.drawBadge(p);
    this.attach(ctx.canvas);
    // dev entry (?scene=globe&lon=10&lat=30&dist=4.6&demo=1)
    const o = ctx.opts;
    if (o.lon !== undefined || o.lat !== undefined) {
      this.yaw = this.yawT = -(Number(o.lon ?? 0) * Math.PI) / 180;
      this.pitch = this.pitchT = (Number(o.lat ?? 0) * Math.PI) / 180;
      this.autoSpin = 0;
    }
    if (o.dist !== undefined) this.dist = this.distT = Number(o.dist);
    if (o.demo) {
      const st: Record<string, CupVis> = {};
      CUPS.forEach((c, i) => (st[c.id] = i < 2 ? 'done' : i === 2 ? 'open' : i < 5 ? 'open' : 'locked'));
      this.setStates(st);
      if (o.focus) this.focusCup(String(o.focus));
    }
    this.camera.position.z = this.dist;
    this.applyRotation();
    this.updateSun();
  }

  /** repaint a pin's numbered badge: dark disc, ring in the cup colour (grey locked, green done), the cup number (a tick mark when done) */
  private drawBadge(p: Pin): void {
    const g = p.badgeCanvas.getContext('2d')!;
    const S = 128, c = S / 2;
    const col = p.vis === 'locked' ? '#7d8799' : p.vis === 'done' ? '#4dffa0' : '#' + p.accent.getHexString();
    g.clearRect(0, 0, S, S);
    const glow = g.createRadialGradient(c, c, S * 0.28, c, c, S * 0.5);
    glow.addColorStop(0, col + 'aa');
    glow.addColorStop(1, col + '00');
    g.fillStyle = glow;
    g.fillRect(0, 0, S, S);
    g.fillStyle = p.vis === 'locked' ? '#0b0f18' : '#060a14';
    g.beginPath();
    g.arc(c, c, S * 0.33, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = col;
    g.stroke();
    g.fillStyle = p.vis === 'locked' ? '#aab3c4' : '#ffffff';
    g.font = `italic 800 ${S * 0.46}px Oxanium, 'Arial Black', Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(p.num), c, c + 4);
    if (p.vis === 'done') {
      g.strokeStyle = '#4dffa0';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(S * 0.7, S * 0.22);
      g.lineTo(S * 0.77, S * 0.3);
      g.lineTo(S * 0.9, S * 0.12);
      g.stroke();
    }
    p.badgeTex.needsUpdate = true;
  }

  /** set cup states (locked / open / done) */
  setStates(states: Record<string, CupVis>): void {
    for (const p of this.pins) {
      p.vis = states[p.id] ?? 'locked';
      const base = p.vis === 'locked' ? new Color(0.45, 0.5, 0.6) : p.vis === 'done' ? new Color(0.3, 1.5, 0.65) : p.accent.clone().multiplyScalar(2.4);
      p.headMat.color.copy(base).multiplyScalar(p.vis === 'locked' ? 0.9 : 1.1);
      p.discMat.uniforms.uCol.value.copy(base);
      p.beamMat.uniforms.uCol.value.copy(base);
      p.beam.visible = p.vis !== 'locked';
      p.discMat.uniforms.uAlpha.value = p.vis === 'locked' ? 0.45 : 1;
      this.drawBadge(p);
    }
    for (const a of this.arcs) {
      const sa = states[a.a], sb = states[a.b];
      const done = sa === 'done' && sb !== 'locked';
      (a.mat.uniforms.uCol.value as Color).copy(done ? new Color(0.3, 1.5, 0.8) : new Color(0.3, 0.65, 1.5));
      a.mat.uniforms.uDone.value = done ? 1 : 0;
      a.mat.uniforms.uAlpha.value = done ? 0.9 : 0.3;
    }
  }

  /** rotate the globe so a cup faces the camera */
  focusCup(id: string): void {
    const p = this.pins.find((x) => x.id === id);
    this.focusId = id;
    if (!p || !p.onGlobe) return;
    const lonT = -(p.lon * Math.PI) / 180;
    // shortest way round
    let d = lonT - this.yawT;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yawT += d;
    this.pitchT = Math.max(-0.9, Math.min(0.9, (p.lat * Math.PI) / 180 * 0.85));
    if (this.distT > 4.1) this.distT = 4.1;
    this.idle = -2.5;
    this.velYaw = this.velPitch = 0;
  }

  /** screen position (css px inside the canvas) of a cup pin and whether it faces the camera */
  project(id: string): { x: number; y: number; visible: boolean } {
    const p = this.pins.find((x) => x.id === id);
    const { width, height } = this.ctx.gl.size;
    if (!p) return { x: -999, y: -999, visible: false };
    p.core.getWorldPosition(this.tmp);
    let visible = true;
    if (p.onGlobe) {
      this.tmp2.copy(this.tmp).normalize();
      visible = this.tmp2.dot(this.tmp.clone().sub(this.camera.position).normalize().negate()) > 0.16;
    }
    this.tmp.project(this.camera);
    return { x: (this.tmp.x * 0.5 + 0.5) * width, y: (-this.tmp.y * 0.5 + 0.5) * height, visible: visible && Math.abs(this.tmp.x) < 1.05 };
  }

  private applyRotation(): void {
    this.globe.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
  }

  /** the sun is fixed in view space; the shaders also need it in the globe's object space (cloud shadows) */
  private updateSun(): void {
    this.globe.updateMatrixWorld(true);
    this.tq.copy(this.globe.quaternion).invert();
    this.tmp.copy(this.sunW).applyQuaternion(this.tq);
    (this.earthMat.uniforms.uSunO.value as Vector3).copy(this.tmp);
    (this.cloudMat.uniforms.uSunO.value as Vector3).copy(this.tmp);
  }

  private attach(el: HTMLElement): void {
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onDown = (e: PointerEvent): void => {
    this.ctx.canvas.setPointerCapture(e.pointerId);
    this.pointer.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dragging = true;
    this.velYaw = this.velPitch = 0;
    this.idle = 0;
    if (this.pointer.size === 2) this.pinchD = this.pinchDist();
  };
  private pinchDist(): number {
    const [a, b] = [...this.pointer.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private onMove = (e: PointerEvent): void => {
    const p = this.pointer.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.idle = 0;
    if (this.pointer.size >= 2) {
      const d = this.pinchDist();
      if (this.pinchD > 0 && d > 0) this.distT = Math.max(DIST_MIN, Math.min(DIST_MAX, this.distT * (this.pinchD / d)));
      this.pinchD = d;
      return;
    }
    // drag speed follows the zoom: a closer globe rotates less per pixel
    const k = this.dist / DIST_DEFAULT;
    this.yawT += dx * 0.0062 * k;
    this.pitchT = Math.max(-1.1, Math.min(1.1, this.pitchT + dy * 0.0046 * k));
    this.velYaw = dx * 0.0062 * k * 60;
    this.velPitch = dy * 0.0046 * k * 60;
  };
  private onUp = (e: PointerEvent): void => {
    this.pointer.delete(e.pointerId);
    this.pinchD = 0;
    if (this.pointer.size === 0) this.dragging = false;
  };
  private onWheel = (e: WheelEvent): void => {
    this.distT = Math.max(DIST_MIN, Math.min(DIST_MAX, this.distT * Math.exp(e.deltaY * 0.0012)));
    this.idle = 0;
  };

  update(): void {
    /* no fixed-step simulation */
  }

  render(_a: number, dt: number): void {
    this.time += dt;
    this.idle += dt;
    if (!this.dragging) {
      if (Math.abs(this.velYaw) > 0.02 || Math.abs(this.velPitch) > 0.02) {
        this.yawT += this.velYaw * dt;
        this.pitchT = Math.max(-1.1, Math.min(1.1, this.pitchT + this.velPitch * dt));
        const f = Math.exp(-2.6 * dt);
        this.velYaw *= f;
        this.velPitch *= f;
      } else if (this.idle > 2) this.yawT += this.autoSpin * dt;
    }
    this.yaw += (this.yawT - this.yaw) * (1 - Math.exp(-10 * dt));
    this.pitch += (this.pitchT - this.pitch) * (1 - Math.exp(-8 * dt));
    this.dist += (this.distT - this.dist) * (1 - Math.exp(-7 * dt));
    this.camera.position.z = this.dist;
    this.applyRotation();
    this.updateSun();

    const cloudU = this.time * 0.0016;
    this.earthMat.uniforms.uTime.value = this.time;
    this.earthMat.uniforms.uCloudU.value = cloudU;
    this.cloudMat.uniforms.uCloudU.value = cloudU;
    this.skyMat.uniforms.uTime.value = this.time;
    this.moon.rotation.y += dt * 0.12;
    this.moon.position.y = 0.44 + Math.sin(this.time * 0.6) * 0.03;
    this.moonMat.uniforms.uSunV.value.copy(this.sunW);

    // pins: pulse + head spin, the focused cup is bigger
    for (const p of this.pins) {
      const pulse = (this.time * 0.8 + p.lon * 0.01) % 1;
      const target = p.id === this.focusId ? 1.35 : 1;
      p.scale += (target - p.scale) * (1 - Math.exp(-8 * dt));
      p.group.scale.setScalar(p.scale);
      p.discMat.uniforms.uPulse.value = pulse;
      p.beamMat.uniforms.uPulse.value = this.time * 0.8;
      p.core.rotation.y = this.time * 1.8 + p.lon;
      p.core.position.y = 0.28 + (p.vis === 'locked' ? -0.28 : Math.sin(this.time * 2.4 + p.lat) * 0.008);
      p.core.scale.set(0.8, p.vis === 'locked' ? 0.8 : 1.3, 0.8);
      p.badge.position.y = p.core.position.y + 0.07;
      p.core.visible = p.badge.visible = !this.domMarkers;
    }
    for (const a of this.arcs) a.mat.uniforms.uTime.value = this.time;
    this.orbitMat.uniforms.uTime.value = this.time;

    const { width, height } = this.ctx.gl.size;
    if (Math.abs(this.camera.aspect - width / height) > 1e-3) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    // fit the globe: keep it fully visible on short / narrow screens
    const wantFov = this.camera.aspect < 1.5 ? 44 : 32;
    if (this.camera.fov !== wantFov) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    this.viewShift += (this.viewShiftTarget - this.viewShift) * (1 - Math.exp(-7 * dt));
    // the whole picture sits a little lower in the frame so the tallest pins (beam + badge, and the moon's) never touch the top edge
    // under the map screen's header band
    const dropY = this.camera.aspect < 1.5 ? 0.02 : 0.055;
    const sz = width + 'x' + height;
    if (Math.abs(this.viewShift - this.lastShift) > 1e-4 || dropY !== this.lastDrop || sz !== this.lastSize || !Number.isFinite(this.lastShift)) {
      this.lastSize = sz;
      this.lastShift = this.viewShift;
      this.lastDrop = dropY;
      this.camera.setViewOffset(width, height, -this.viewShift * width, -dropY * height, width, height);
    }
  }

  getState(): Record<string, unknown> {
    return { yaw: +this.yaw.toFixed(2), pitch: +this.pitch.toFixed(2), dist: +this.dist.toFixed(2), bakeMs: Math.round(this.bakeMs), pins: this.pins.map((p) => `${p.id}:${p.vis}`) };
  }

  dispose(): void {
    const el = this.ctx.canvas;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    for (const d of this.disposables) d.dispose();
  }
}

