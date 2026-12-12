import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, Uniform } from 'three';
import type { ArenaUniforms } from './shaders';
import { ARENA, T8 } from './structure';
import type { ArenaTheme } from './themes';

/**
 * Backdrop card: the back wall of the hall (between the stands and the ceiling beam) is the one thing every wide TV shot shows above the
 * crowd, so each theme paints it differently: ONE draw call, eight quads, one procedural fragment function chosen by a compile-time define
 * (rustbelt furnace windows / neon skyline / sandstone arches onto a dusk desert / ice wall with aurora windows / harbour windows with
 * a water strip and cranes / carnival stripes with bulb arches / lunar-base portholes onto Earth). Drawn in front of the dark wall and behind
 * the jumbotron-sized back screens.
 */
export const CARD = { apothem: 18.3, y0: 3.45, h: 4.85, w: 14.2, pitch: 3.55 };

const THEME_INDEX: Record<string, number> = { rustbelt: 0, neon: 1, sandstorm: 2, ice: 3, canal: 4, carnival: 5, orbital: 6 };

export function buildWallCard(theme: ArenaTheme, u: ArenaUniforms): { mesh: Mesh; dispose(): void } {
  const pos: number[] = [], uv: number[] = [], edge: number[] = [], idx: number[] = [];
  const a = CARD.apothem;
  for (let k = 0; k < 8; k++) {
    const th = k * (Math.PI / 4);
    const cx = Math.cos(th) * a, cz = Math.sin(th) * a;
    const tx = -Math.sin(th), tz = Math.cos(th);
    const base = pos.length / 3;
    for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      pos.push(cx + tx * sx * CARD.w * 0.5, CARD.y0 + sy * CARD.h, cz + tz * sx * CARD.w * 0.5);
      uv.push(sx * 0.5 + 0.5, sy);
      edge.push(k);
    }
    // wound so the face points at the ring centre (seen from inside only)
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  void T8;
  void ARENA;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('aEdge', new Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new ShaderMaterial({
    defines: { THEME: THEME_INDEX[theme.id] ?? 0 },
    uniforms: { uTime: u.uTime, uW: new Uniform(CARD.w), uH: new Uniform(CARD.h), uPitch: new Uniform(CARD.pitch), uGain: new Uniform(1.0) },
    vertexShader: /* glsl */ `
      attribute float aEdge; varying vec2 vUv; varying float vE;
      void main(){ vUv = uv; vE = aEdge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uW; uniform float uH; uniform float uPitch; uniform float uGain;
      varying vec2 vUv; varying float vE;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
      float line(float d, float w){ return smoothstep(w, w * 0.4, abs(d)); }

      vec3 card(vec2 p, vec2 uv, float t, float E){
        // p: metres from the edge centre (x) / from the card bottom (y); wx: metres from the centre of the current window cell
        float cell = floor(p.x / uPitch + 0.5);
        float wx = p.x - cell * uPitch;
        float cid = cell + E * 7.0;
        vec3 c = vec3(0.0);
#if THEME == 0
        // brick wall, furnace windows, rusty pipes
        vec2 b = vec2(p.x / 0.62, p.y / 0.22); float row = floor(b.y); b.x += mod(row, 2.0) * 0.5;
        vec2 f = fract(b), id = floor(b);
        float mortar = min(step(f.x, 0.05) + step(f.y, 0.1), 1.0);
        c = mix(vec3(0.07, 0.04, 0.035), vec3(0.15, 0.08, 0.055), h21(id)) * (1.0 - 0.5 * mortar);
        c *= 0.55 + 0.6 * vn(p * vec2(0.5, 0.35) + E);
        c += vec3(0.5, 0.2, 0.05) * 0.1 * smoothstep(1.4, 0.0, p.y);
        vec2 wp = vec2(wx, p.y - 2.45);
        float d = sdBox(wp, vec2(1.1, 1.45));
        float px = wx - 0.0; float pipeX = abs(abs(wx) - uPitch * 0.5 + 0.35);
        if (d < 0.0) {
          float hot = smoothstep(1.5, -1.5, wp.y);
          vec3 fur = mix(vec3(0.16, 0.08, 0.06), vec3(1.0, 0.42, 0.08), hot * hot);
          fur *= 0.8 + 0.25 * vn(vec2(wp.x * 2.0, wp.y * 1.2 - t * 0.6) + cid) + 0.1 * sin(t * 7.0 + cid * 3.0);
          float bars = step(0.07, abs(fract(wp.x / 0.55 + 0.5) - 0.5) * 0.55) * step(0.06, abs(fract(wp.y / 0.62) - 0.5) * 0.62);
          c = fur * bars + vec3(0.04) * (1.0 - bars);
          c *= 1.0 + 0.5 * hot;
        } else if (d < 0.14) c = vec3(0.26, 0.2, 0.18) * (0.6 + 0.4 * h21(floor(p * 6.0)));
        float pipe = step(abs(wx - uPitch * 0.5 * sign(wx)), 0.17) * step(1.2, abs(wx));
        float shade = 1.0 - ((abs(wx - uPitch * 0.5 * sign(wx)) / 0.17)*(abs(wx - uPitch * 0.5 * sign(wx)) / 0.17));
        c = mix(c, vec3(0.3, 0.14, 0.07) * (0.4 + 0.8 * shade) * (0.8 + 0.2 * step(0.5, fract(p.y / 1.2))), pipe);
#elif THEME == 1
        // neon skyline: building slabs with lit windows, neon roof lines, a magenta / cyan base line
        c = mix(vec3(0.015, 0.01, 0.04), vec3(0.12, 0.02, 0.14), uv.y);
        for (int l = 0; l < 2; l++) {
          float sc = l == 0 ? 1.4 : 0.9;
          float bx = floor(p.x / sc + float(l) * 3.0);
          float bh = (l == 0 ? 1.1 : 0.7) + (l == 0 ? 2.6 : 3.4) * h21(vec2(bx, E + float(l)));
          if (p.y < bh) {
            vec3 body = l == 0 ? vec3(0.012, 0.01, 0.03) : vec3(0.03, 0.015, 0.06);
            vec2 wcell = vec2(p.x / 0.22, p.y / 0.3); vec2 wid = floor(wcell); vec2 wf = fract(wcell);
            float lit = step(0.72, h21(wid + bx * 7.0 + float(l) * 31.0 + floor(t * 0.15 * h21(wid)))) * step(0.15, wf.x) * step(wf.x, 0.8) * step(0.2, wf.y) * step(wf.y, 0.75);
            vec3 wc = mix(vec3(1.0, 0.18, 0.6), vec3(0.1, 0.9, 1.0), h21(wid + 5.0 + bx)) * (l == 0 ? 0.9 : 0.5);
            c = body + wc * lit;
            float roof = line(p.y - bh, 0.05);
            vec3 nc = mix(vec3(1.0, 0.1, 0.55), vec3(0.1, 0.9, 1.0), step(0.5, h21(vec2(bx, 9.0 + float(l)))));
            c += nc * roof * 2.0 * step(0.45, h21(vec2(bx, 3.0 + float(l))));
            // vertical neon sign
            float sx = abs(fract(p.x / sc + float(l) * 3.0) - 0.5);
            c += nc * 1.6 * step(sx, 0.045) * step(0.8, h21(vec2(bx, 17.0))) * step(0.3, p.y) * step(p.y, bh - 0.2);
            break;
          }
        }
        c += vec3(1.0, 0.1, 0.55) * line(p.y - 0.12, 0.035) * 1.6 + vec3(0.1, 0.9, 1.0) * line(p.y - 0.28, 0.02) * 1.2;
#elif THEME == 2
        // sandstone wall, pointed arches onto a dusk desert, turquoise tile frieze
        vec2 blk = floor(p / vec2(0.8, 0.4));
        c = mix(vec3(0.17, 0.12, 0.07), vec3(0.25, 0.18, 0.1), h21(blk)) * (0.85 + 0.15 * vn(p * 3.0));
        vec2 bf = fract(p / vec2(0.8, 0.4)); c *= 1.0 - 0.45 * min(step(bf.x, 0.03) + step(bf.y, 0.05), 1.0);
        float ay = p.y - 0.2;
        float w = 1.05 * clamp(1.0 - max(ay - 2.1, 0.0) / 1.5, 0.0, 1.0);
        float inArch = step(abs(wx), w) * step(0.0, ay) * step(ay, 3.6);
        float arc = step(abs(wx), w + 0.16) * step(ay, 3.75) - inArch;
        if (inArch > 0.5) {
          float s = clamp(ay / 3.4, 0.0, 1.0);
          vec3 sky = mix(vec3(1.0, 0.5, 0.14), vec3(0.28, 0.12, 0.34), smoothstep(0.0, 1.0, s * 1.3));
          float sun = smoothstep(0.34, 0.0, length(vec2(wx * 0.6 + 0.2, (ay - 0.9) * 0.9)));
          sky += vec3(1.0, 0.7, 0.3) * sun * 1.4;
          float dune = 0.55 + 0.2 * sin(wx * 2.3 + cid) + 0.12 * sin(wx * 5.0);
          float mina = step(abs(wx - 0.5 * sin(cid * 2.1)), 0.05) * step(ay, 1.6 + h21(vec2(cid, 2.0)));
          c = ay < dune || mina > 0.5 ? vec3(0.06, 0.035, 0.03) : sky;
        } else if (arc > 0.5) {
          c = vec3(0.1, 0.5, 0.55) * (0.55 + 0.4 * step(0.5, fract(p.y * 5.0 + wx * 5.0)));
        }
        float frz = step(4.25, p.y) * step(p.y, 4.8);
        vec2 q = vec2(fract(p.x / 0.5) - 0.5, fract((p.y - 4.25) / 0.55) - 0.5);
        float star = max(abs(q.x) + abs(q.y), max(abs(q.x), abs(q.y)) * 1.3);
        c = mix(c, mix(vec3(0.05, 0.3, 0.34), vec3(0.8, 0.55, 0.15), step(star, 0.3) * step(0.22, star)), frz);
#elif THEME == 3
        // ice wall: pale panels, hairline cracks, frosted windows onto an aurora, icicle teeth under the top beam
        c = mix(vec3(0.05, 0.09, 0.13), vec3(0.12, 0.2, 0.28), vn(p * 0.6 + E));
        vec2 pf = fract(p / vec2(1.4, 1.1)); c *= 1.0 - 0.5 * min(step(pf.x, 0.025) + step(pf.y, 0.03), 1.0);
        float crack = smoothstep(0.012, 0.0, abs(vn(p * 2.6 + 3.0) - 0.5));
        c += vec3(0.3, 0.55, 0.7) * crack * 0.35;
        float d = sdBox(vec2(wx, p.y - 2.4), vec2(1.0, 1.6));
        if (d < 0.0) {
          float g = 0.5 + 0.5 * sin(wx * 2.2 + t * 0.35 + sin(p.y * 0.9 + t * 0.2 + cid) * 2.0);
          vec3 au = mix(vec3(0.1, 1.0, 0.5), vec3(0.6, 0.25, 1.0), smoothstep(0.2, 1.0, uv.y));
          vec3 sky = vec3(0.01, 0.03, 0.08) + au * g * smoothstep(0.1, 0.9, uv.y) * 0.55;
          sky += step(0.985, h21(floor(vec2(wx, p.y) * 14.0 + cid))) * 0.8;
          float frost = smoothstep(0.0, -0.45, d);
          c = mix(vec3(0.5, 0.7, 0.8) * (0.5 + 0.5 * vn(vec2(wx, p.y) * 14.0)), sky, frost);
        } else if (d < 0.1) c = vec3(0.35, 0.5, 0.6);
        float tooth = abs(fract(p.x / 0.42) - 0.5) * 2.0;
        float ih = 0.35 + 0.5 * h21(vec2(floor(p.x / 0.42), E));
        c = mix(c, vec3(0.45, 0.7, 0.85), step(uH - ih * (1.0 - tooth * 0.9) , p.y) * 0.75);
#elif THEME == 4
        // harbour: corrugated warehouse wall with girder X-bracing, wide windows onto the canal (cranes, containers, a water strip)
        float rib = 0.5 + 0.5 * sin(p.x * 17.0);
        c = vec3(0.05, 0.075, 0.085) * (0.55 + 0.6 * rib) * (0.7 + 0.5 * vn(p * vec2(0.3, 1.2) + E));
        float bx = abs(fract(p.x / 1.9) - 0.5) * 1.9;
        float diag = line(fract((p.y + bx) / 1.2) - 0.5, 0.04) + line(fract((p.y - bx) / 1.2) - 0.5, 0.04);
        c = mix(c, vec3(0.2, 0.075, 0.04), min(diag, 1.0) * step(4.1, p.y) * 0.8);
        float cw = floor(p.x / (uPitch * 2.0) + 0.5);
        float lx = p.x - cw * uPitch * 2.0;
        float d = sdBox(vec2(lx, p.y - 2.25), vec2(3.0, 1.35));
        if (d < 0.0) {
          float v = (p.y - 0.9) / 2.7;
          float hor = 0.4;
          vec3 sky = mix(vec3(1.0, 0.42, 0.12), vec3(0.04, 0.15, 0.22), smoothstep(hor, 1.0, v));
          sky += vec3(1.0, 0.65, 0.3) * smoothstep(0.25, 0.0, abs(v - hor)) * 0.5;
          float x2 = lx + cw * 3.7;
          float crane = step(abs(x2 - 1.0), 0.05) * step(v, 0.95) + step(abs(v - 0.88), 0.025) * step(-0.4, x2 - 1.0) * step(x2 - 1.0, 1.8) + step(abs(x2 + 1.6), 0.04) * step(v, 0.75);
          float cont = step(v, hor + 0.1 + 0.1 * floor(h21(vec2(floor(x2 * 1.7), 4.0)) * 3.0)) * step(hor - 0.02, v) * step(0.2, h21(vec2(floor(x2 * 1.7), 1.0)));
          if (v < hor) {
            float rip = sin(lx * 9.0 + sin(v * 30.0 + t * 1.3) * 1.5 + t * 0.9);
            sky = mix(vec3(0.02, 0.07, 0.1), vec3(1.0, 0.45, 0.15), 0.55 * (0.5 + 0.5 * rip) * smoothstep(0.0, hor, v) * smoothstep(0.35, 0.0, abs(lx * 0.3)));
            sky += vec3(0.3, 0.8, 1.0) * step(0.995, h21(floor(vec2(lx * 6.0, v * 40.0)) + floor(t))) * 0.8;
          }
          c = (crane > 0.5 || cont > 0.5) ? vec3(0.02, 0.03, 0.035) : sky;
          float lamp = step(0.0, h21(vec2(floor(x2 * 2.0), 8.0)) - 0.8) * smoothstep(0.05, 0.0, length(vec2(fract(x2 * 2.0) - 0.5, (v - hor - 0.12) * 1.5)));
          c += vec3(1.0, 0.8, 0.5) * lamp * 1.6;
        } else if (d < 0.12) c = vec3(0.35, 0.16, 0.08);
#elif THEME == 5
        // carnival: painted stripes, scallops, bulb-ringed arches
        float sid = floor(p.x / 0.5);
        vec3 sc = mod(sid, 3.0) < 0.5 ? vec3(0.03, 0.17, 0.08) : mod(sid, 3.0) < 1.5 ? vec3(0.22, 0.17, 0.03) : vec3(0.2, 0.035, 0.11);
        c = sc * (0.7 + 0.3 * vn(p * 2.0));
        vec2 sq = vec2(fract(p.x / 0.8) - 0.5, p.y - (uH - 0.1));
        float sca = step(length(vec2(sq.x * 0.8, sq.y + 0.0)) , 0.4);
        c = mix(c, mod(floor(p.x / 0.8), 2.0) > 0.5 ? vec3(0.9, 0.7, 0.1) * 0.6 : vec3(0.15, 0.6, 0.3) * 0.6, sca);
        vec2 ap = vec2(wx, p.y - 1.6);
        float ar = length(vec2(ap.x, max(ap.y, 0.0))) ;
        float inA = step(ar, 1.05) * step(-1.6, ap.y);
        c = mix(c, vec3(0.04, 0.01, 0.06) + vec3(0.3, 0.1, 0.4) * smoothstep(1.4, 0.0, length(ap - vec2(0.0, 0.6))) * 0.4, inA);
        float ang = atan(ap.y, ap.x);
        float ring = abs(ar - 1.25);
        float bulbs = smoothstep(0.1, 0.03, length(vec2(ring, (fract(ang * 5.0 + 0.5) - 0.5) * 0.22))) * step(0.0, ap.y);
        vec3 bc = vec3(0.5) + 0.5 * cos(6.2831 * (floor(ang * 5.0 + 0.5) / 7.0 + vec3(0.0, 0.33, 0.67)));
        float blink = step(0.5, fract(t * 0.8 + floor(ang * 5.0 + 0.5) * 0.37 + cid * 0.2));
        c += bc * bulbs * (1.2 + 1.4 * blink);
        float cf = step(0.965, h21(floor(p * 7.0 + E)));
        c += cf * (0.5 + 0.5 * cos(6.2831 * (h21(floor(p * 7.0)) + vec3(0.0, 0.33, 0.67)))) * 0.5;
#else
        // lunar base: panelled wall with LED lines and portholes onto Earth
        vec2 pf = fract(p / vec2(1.2, 0.8));
        c = vec3(0.07, 0.065, 0.1) * (0.8 + 0.4 * h21(floor(p / vec2(1.2, 0.8)))) * (1.0 - 0.5 * min(step(pf.x, 0.025) + step(pf.y, 0.04), 1.0));
        c += vec3(0.7, 0.4, 1.0) * line(p.y - 0.3, 0.03) * 0.9 + vec3(0.4, 0.8, 1.0) * line(p.y - 4.55, 0.025) * 0.9;
        vec2 hp = vec2(wx, p.y - 2.45);
        float r = length(hp);
        float R = 1.2;
        if (r < R) {
          vec3 sp = vec3(0.004, 0.005, 0.016) + step(0.985, h21(floor(hp * 30.0 + cid))) * vec3(0.9, 0.9, 1.0) * 0.9;
          vec2 ec = vec2(0.28 * sin(cid * 1.7), -0.2 + 0.2 * cos(cid * 2.3));
          float er = 0.78 + 0.1 * sin(cid * 3.1);
          vec2 q = (hp - ec) / er;
          float ql = length(q);
          if (ql < 1.0) {
            vec3 n = vec3(q, sqrt(1.0 - ql * ql));
            vec3 L = normalize(vec3(0.7 + 0.5 * sin(cid), 0.4, 0.6));
            float dif = clamp(dot(n, L), 0.0, 1.0);
            float land = smoothstep(0.52, 0.58, vn(q * 2.6 + cid * 3.0 + vec2(t * 0.01, 0.0)));
            float cl = smoothstep(0.55, 0.9, vn(q * 4.0 + vec2(t * 0.03, cid)));
            vec3 al = mix(vec3(0.05, 0.2, 0.55), vec3(0.18, 0.4, 0.15), land);
            al = mix(al, vec3(0.95), cl * 0.75);
            sp = al * (0.04 + 1.05 * pow(dif, 0.85)) + vec3(0.2, 0.5, 1.0) * pow(1.0 - n.z, 3.0) * (0.15 + 0.8 * dif);
          }
          c = sp;
        } else if (r < R + 0.12) c = vec3(0.32, 0.32, 0.42) * (0.6 + 0.4 * sin(atan(hp.y, hp.x) * 12.0));
        else c += vec3(0.8, 0.5, 1.0) * line(r - (R + 0.2), 0.02) * 1.4;
#endif
        return c;
      }

      void main(){
        vec2 p = vec2((vUv.x - 0.5) * uW, vUv.y * uH);
        vec3 c = card(p, vUv, uTime, vE);
        c *= 0.62 + 0.38 * smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        c *= 0.8 + 0.2 * smoothstep(0.0, 0.04, min(vUv.x, 1.0 - vUv.x));
        gl_FragColor = vec4(c * uGain, 1.0);
      }`,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose(): void {
      g.dispose();
      mat.dispose();
    },
  };
}
