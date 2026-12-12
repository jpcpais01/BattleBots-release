/** GLSL for the world-map globe: a one-time bake of the Earth maps plus the cheap per-frame render shaders. */

export const NOISE = /* glsl */ `
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

export const BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const BAKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tC; uniform sampler2D tCoast; uniform vec2 uTexel; uniform vec2 uTexelB;
const float PI = 3.14159265;
${NOISE}
// mountain / ice / steppe map: wide 13-tap blur (about 3 texels) so the low-res painted ridges have no pixel steps once thresholded
vec4 blurB(vec2 uv){
  vec2 t = uTexelB * 1.6;
  vec4 s = texture2D(tB, uv) * 4.0;
  s += (texture2D(tB, uv + vec2(t.x, 0.0)) + texture2D(tB, uv - vec2(t.x, 0.0)) + texture2D(tB, uv + vec2(0.0, t.y)) + texture2D(tB, uv - vec2(0.0, t.y))) * 2.0;
  s += texture2D(tB, uv + t) + texture2D(tB, uv - t) + texture2D(tB, uv + vec2(t.x, -t.y)) + texture2D(tB, uv + vec2(-t.x, t.y));
  s += (texture2D(tB, uv + vec2(t.x * 2.2, 0.0)) + texture2D(tB, uv - vec2(t.x * 2.2, 0.0)) + texture2D(tB, uv + vec2(0.0, t.y * 2.2)) + texture2D(tB, uv - vec2(0.0, t.y * 2.2))) * 0.75;
  return s / 19.0;
}
float fbmN(vec3 p){
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < OCT; i++) { s += a * vnoise(p); t += a; p = p * 2.03 + vec3(1.7, 9.2, 3.3); a *= 0.5; }
  return s / t;
}
vec3 dirOf(vec2 uv){
  float lon = (uv.x - 0.5) * 2.0 * PI;
  float lat = (uv.y - 0.5) * PI;
  return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
}
float seaIceAt(float latDeg, float n2){
  float thr = latDeg < 0.0 ? 66.0 : 72.0;
  return smoothstep(thr, thr + 9.0, abs(latDeg) + (n2 - 0.5) * 14.0);
}
void main(){
  vec3 n = dirOf(vUv);
  float latDeg = degrees(asin(clamp(n.y, -1.0, 1.0)));
  float al = abs(latDeg);
#if MODE == 2
  // ---- clouds: wispy layered streaks. The noise lives in (cos lon, sin lon, lat) space with the latitude axis compressed, so every feature is
  // stretched east-west (tileable in u); two strong domain warps bend the streaks into jet-stream swirls and a finer cross-layer frays them
  float lon = atan(n.x, n.z);
  float lat = radians(latDeg);
  vec3 p = vec3(cos(lon) * 2.1, sin(lon) * 2.1, lat * 8.5);
  vec3 w1 = vec3(fbmN(p * 0.55 + 1.3), fbmN(p * 0.55 + 7.1), fbmN(p * 0.55 + 3.7)) - 0.5;
  vec3 pw = p + w1 * vec3(2.6, 2.6, 1.7);
  vec3 w2 = vec3(fbmN(pw * 1.4 + 5.2), fbmN(pw * 1.4 + 2.9), fbmN(pw * 1.4 + 8.4)) - 0.5;
  pw += w2 * vec3(1.3, 1.3, 0.8);
  float f1 = fbmN(pw * vec3(1.0, 1.0, 1.0));
  float f2 = fbmN(pw * vec3(2.2, 2.2, 3.4) + 11.0);          // finer, more latitude-sensitive layer: the thin wisps
  float band = 0.5 + 0.5 * cos(lat * 6.0 - 0.2);               // the planetary circulation belts (more cloud in the ITCZ / storm tracks)
  float c = f1 * 0.62 + f2 * 0.38 + (band - 0.5) * 0.36;
  float cover = smoothstep(0.5, 0.84, c);                      // thin coverage: only the upper tail of the noise survives
  float streak = smoothstep(0.3, 0.75, f2);                     // fine wisps riding on top
  gl_FragColor = vec4(clamp(cover * (0.45 + 0.7 * streak), 0.0, 1.0), 0.0, 0.0, 1.0);
#else
  vec4 A = texture2D(tA, vUv);
  float coast = texture2D(tCoast, vUv).r;
  float n1 = fbmN(n * 4.0);
  float n2 = fbmN(n * 15.0 + 7.0);
  float n3 = vnoise(n * 110.0);
  // land coverage: the painted mask blurred with a 3x3 tent (about 3 texels wide ramp) so the coastline is a smooth iso-line rather than a
  // texel staircase; aux stores the soft coverage, the Earth shader thresholds it with a screen-space width
  float cov = A.r * 4.0;
  cov += (texture2D(tA, vUv + vec2(uTexel.x, 0.0)).r + texture2D(tA, vUv - vec2(uTexel.x, 0.0)).r + texture2D(tA, vUv + vec2(0.0, uTexel.y)).r + texture2D(tA, vUv - vec2(0.0, uTexel.y)).r) * 2.0;
  cov += texture2D(tA, vUv + uTexel).r + texture2D(tA, vUv - uTexel).r + texture2D(tA, vUv + vec2(uTexel.x, -uTexel.y)).r + texture2D(tA, vUv + vec2(-uTexel.x, uTexel.y)).r;
  vec2 u2 = uTexel * 2.0;
  cov += (texture2D(tA, vUv + vec2(u2.x, 0.0)).r + texture2D(tA, vUv - vec2(u2.x, 0.0)).r + texture2D(tA, vUv + vec2(0.0, u2.y)).r + texture2D(tA, vUv - vec2(0.0, u2.y)).r) * 0.75;
  cov += (texture2D(tA, vUv + u2).r + texture2D(tA, vUv - u2).r + texture2D(tA, vUv + vec2(u2.x, -u2.y)).r + texture2D(tA, vUv + vec2(-u2.x, u2.y)).r) * 0.5;
  cov /= 21.0;
  float land = smoothstep(0.36, 0.64, cov);
  float depthK = smoothstep(0.03, 0.4, coast + (n2 - 0.5) * 0.12);
  float seaIce = seaIceAt(latDeg, n2);
#if MODE == 1
  // ---- aux: land mask, shallow water, city lights, sea ice
  vec4 Cc = texture2D(tC, vUv);
  float speck = smoothstep(0.55, 0.8, vnoise(n * 180.0) * 0.6 + fbmN(n * 60.0) * 0.5);
  float lights = Cc.r * (0.8 + 0.4 * vnoise(n * 240.0)) + Cc.b * speck * 0.55 + Cc.b * 0.07;
  lights *= land * (1.0 - smoothstep(60.0, 72.0, al) * 0.85);
  gl_FragColor = vec4(cov, depthK * (1.0 - land), clamp(lights, 0.0, 1.0), seaIce * (1.0 - land));
#else
  // ---- surface: biome colour from the painted maps + noise, and a height for relief shading
  // the painted biome maps are domain-warped so the blobs lose their ellipse shapes
  vec2 wp = (vec2(fbmN(n * 6.0 + 2.0), fbmN(n * 6.0 + 11.0)) - 0.5) * 0.05;
  vec4 Aw = texture2D(tA, vUv + wp);
  vec4 B = blurB(vUv + wp);
  float n4 = fbmN(n * 42.0 + 3.0);
  float rg1 = 1.0 - abs(2.0 * fbmN(n * 30.0 + 5.0) - 1.0);
  float rg2 = 1.0 - abs(2.0 * vnoise(n * 95.0 + 2.0) - 1.0);
  float edgeN = n1 * 0.5 + n2 * 0.3 + n4 * 0.2;
  float desert = smoothstep(0.1, 0.8, Aw.g + (edgeN - 0.5) * 2.0);
  float forest = smoothstep(0.15, 0.75, Aw.b + (edgeN - 0.5) * 1.6);
  float steppe = smoothstep(0.15, 0.75, B.b + (edgeN - 0.5) * 1.6);
  float mount = clamp(B.r * (0.55 + 0.9 * n2), 0.0, 1.0);
  float mountH = mount * (0.3 + 0.5 * rg1 * rg1 + 0.35 * rg2 * rg2);
  float h = 0.16 + land * (max(0.0, n1 * 0.5 + n2 * 0.2 - 0.1) * 0.55 + mountH * 0.55 + n4 * 0.04);

  float tropic = 1.0 - smoothstep(10.0, 24.0, al);
  vec3 grass = mix(vec3(0.085, 0.12, 0.035), vec3(0.17, 0.14, 0.055), smoothstep(0.35, 0.65, n2));
  vec3 sav = mix(vec3(0.2, 0.16, 0.065), vec3(0.14, 0.14, 0.055), n2);
  vec3 tfor = vec3(0.022, 0.055, 0.024);
  vec3 bfor = vec3(0.03, 0.06, 0.05);
  vec3 jung = vec3(0.012, 0.05, 0.024);
  vec3 sand = mix(vec3(0.44, 0.33, 0.18), vec3(0.36, 0.22, 0.11), smoothstep(0.35, 0.7, n1));
  sand *= 0.72 + 0.55 * mix(n4, rg2, 0.45);
  vec3 rock = vec3(0.27, 0.225, 0.17);
  vec3 tundra = vec3(0.16, 0.15, 0.11);
  grass = mix(grass * vec3(1.15, 1.0, 0.8), grass * vec3(0.75, 0.95, 1.0), smoothstep(0.3, 0.7, n1));
  vec3 c = grass;
  // farmland patchwork in the temperate belt
  float crop = smoothstep(0.52, 0.72, vnoise(n * 75.0) * 0.6 + n2 * 0.5) * (1.0 - smoothstep(48.0, 60.0, al)) * smoothstep(8.0, 22.0, al);
  c = mix(c, vec3(0.2, 0.2, 0.07), crop * 0.7);
  c = mix(c, sav, max(steppe, 0.35 * tropic * smoothstep(0.4, 0.6, n1)));
  float borealK = smoothstep(44.0, 60.0, al + (n1 - 0.5) * 8.0);
  vec3 fc = mix(mix(tfor, bfor, borealK), jung, tropic);
  c = mix(c, fc, forest * (0.85 + 0.15 * n3));
  float tundraK = smoothstep(58.0, 71.0, al + (n1 - 0.5) * 10.0);
  c = mix(c, tundra, tundraK * (1.0 - forest * 0.4));
  c = mix(c, sand, desert);
  float rockK = smoothstep(0.4, 0.78, mountH + (n4 - 0.5) * 0.35);
  c = mix(c, rock * (0.7 + 0.6 * n4) * (0.85 + 0.35 * rg2), rockK * 0.75 * (1.0 - desert * 0.3));
  float snowAlt = smoothstep(0.7, 1.15, mountH + (rg2 - 0.5) * 0.42 + (n4 - 0.5) * 0.2) * smoothstep(0.45, 1.0, mount) * 0.8;
  float coldK = smoothstep(26.0, 56.0, al);
  float snow = clamp(snowAlt * (0.1 + 0.9 * coldK), 0.0, 1.0);
  float iceBlob = smoothstep(0.3, 0.7, B.g + (n2 - 0.5) * 0.7);
  float antarctic = 1.0 - smoothstep(-68.0, -62.0, latDeg + (n1 - 0.5) * 5.0);
  float arcticLand = smoothstep(72.0, 80.0, latDeg + (n2 - 0.5) * 8.0);
  snow = max(snow, max(max(iceBlob, antarctic), arcticLand * 0.9));
  c = mix(c, vec3(0.66, 0.7, 0.74) * (0.85 + 0.25 * n3), snow);
  c *= 0.85 + 0.3 * n3;

  vec3 deep = vec3(0.004, 0.022, 0.075);
  vec3 mid = vec3(0.008, 0.055, 0.15);
  vec3 shallow = vec3(0.02, 0.21, 0.3);
  vec3 oc = mix(deep, mid, smoothstep(0.35, 0.7, n1));
  oc = mix(oc, shallow, depthK * depthK * (0.55 + 0.45 * n4));
  oc = mix(oc, vec3(0.62, 0.74, 0.82), seaIce * 0.9);

  vec3 col = mix(oc, c, land);
  gl_FragColor = vec4(sqrt(col), clamp(h, 0.0, 1.0));
#endif
#endif
}`;

export const EARTH_VERT = /* glsl */ `
varying vec3 vObj; varying vec3 vVP; varying vec3 vVN;
void main(){
  vObj = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vVP = mv.xyz;
  vVN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;

const UV_BLOCK = /* glsl */ `
  vec3 n = normalize(vObj);
  float lon = atan(n.x, n.z);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  vec2 uvA = vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);
  vec2 uvB = vec2(fract(uvA.x + 0.5), uvA.y);
  vec2 ax = dFdx(uvA), ay = dFdy(uvA), bx = dFdx(uvB), by = dFdy(uvB);
  bool useB = dot(ax, ax) + dot(ay, ay) > dot(bx, bx) + dot(by, by);
  vec2 gx = useB ? bx : ax;
  vec2 gy = useB ? by : ay;
`;

export const EARTH_FRAG = /* glsl */ `
precision highp float;
varying vec3 vObj; varying vec3 vVP; varying vec3 vVN;
uniform sampler2D tSurf; uniform sampler2D tAux; uniform sampler2D tCloud;
uniform vec3 uSunV; uniform vec3 uSunO; uniform float uTime; uniform float uCloudU;
const float PI = 3.14159265;
${NOISE}
vec3 bumpN(vec3 vp, vec3 n, float h, float k){
  vec3 sx = dFdx(vp), sy = dFdy(vp);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * k;
  return normalize(abs(det) * n - grad);
}
void main(){
  ${UV_BLOCK}
  vec4 S = textureGrad(tSurf, uvA, gx, gy);
  vec4 X = textureGrad(tAux, uvA, gx, gy);
  vec3 alb = S.rgb * S.rgb;
  // threshold the baked soft coverage with a width that follows the screen footprint: anti-aliased, smooth coast at every zoom
  float covR = X.r;
  float cw = clamp(fwidth(covR) * 0.9, 0.05, 0.4);
  float land = smoothstep(0.5 - cw, 0.5 + cw, covR);
  vec3 Ng = normalize(vVN);
  vec3 V = normalize(-vVP);
  // relief shading, faded out along the coast where the baked height steps from sea to land
  float coastFade = smoothstep(0.2, 0.5, abs(covR - 0.5));
  vec3 N = bumpN(vVP, Ng, S.a, 0.08 * coastFade * (1.0 - smoothstep(0.015, 0.12, fwidth(land))));

  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
  vec3 north = cross(n, east);
  vec2 sp = vec2(dot(uSunO, east), dot(uSunO, north));
  vec2 shUV = vec2(uvA.x + uCloudU - sp.x * 0.006, uvA.y - sp.y * 0.012);
  float cl = textureGrad(tCloud, shUV, gx * 3.0, gy * 3.0).r;   // blurred (coarser mip): a soft shadow, not a dark copy of the cloud

  float ndlG = dot(Ng, uSunV);
  float day = smoothstep(-0.12, 0.3, ndlG);
  // relief never goes fully black on steep slopes: keep a floor from the unbumped normal
  float ndl = max(dot(N, uSunV), 0.4 * max(ndlG, 0.0));
  vec3 sunCol = vec3(1.0, 0.94, 0.84) * 1.9;
  vec3 col = alb * sunCol * ndl * smoothstep(-0.02, 0.18, ndlG) * (1.0 - 0.38 * smoothstep(0.0, 0.7, cl) * day);
  col += alb * vec3(0.05, 0.075, 0.12) * (0.25 + 0.75 * day);
  col += alb * vec3(0.012, 0.018, 0.035);

  float water = (1.0 - land) * (1.0 - X.a);
  if (water > 0.01) {
    vec3 wv = vec3(vnoise(n * 64.0 + uTime * 0.2), vnoise(n * 64.0 + 9.0 - uTime * 0.16), vnoise(n * 64.0 + 4.0)) - 0.5;
    vec3 wn = normalize(N + wv * 0.03);
    vec3 H = normalize(uSunV + V);
    float nh = max(dot(wn, H), 0.0);
    float glint = pow(nh, 900.0) * 0.1;   // a tight sparkle on the wave facets only: the broad lobes read as a white smudge over the ocean
    float fres = pow(1.0 - max(dot(Ng, V), 0.0), 4.0);
    vec3 refl = vec3(0.1, 0.22, 0.45) * (0.08 + 0.9 * fres) * day;
    col += (sunCol * glint * smoothstep(0.0, 0.2, ndlG) * (1.0 - cl * 0.85) + refl) * water;
  }

  float nightK = 1.0 - smoothstep(-0.2, 0.06, ndlG);
  col += vec3(1.0, 0.64, 0.26) * pow(X.b, 1.1) * 3.4 * nightK * (1.0 - 0.75 * cl);

  // holographic graticule: fine glassy lat / long lines every 15 degrees, brighter towards the limb and on the night side, plus a slow scan band
  {
    float latD = degrees(lat);
    float lonD = degrees(lon);
    float px = (length(dFdx(n)) + length(dFdy(n))) * 57.2958 * 0.9 + 1e-4;
    float dLat = abs(fract(latD / 15.0 + 0.5) - 0.5) * 15.0;
    float dLon = abs(fract(lonD / 15.0 + 0.5) - 0.5) * 15.0 * max(cos(lat), 0.02);
    float eq = smoothstep(px * 1.6, 0.0, abs(latD));
    float gl = smoothstep(px * 0.75, 0.0, dLat);
    float gn = smoothstep(px * 0.75, 0.0, dLon) * (1.0 - smoothstep(72.0, 84.0, abs(latD)));
    float grid = clamp(gl + gn + eq, 0.0, 1.0) * (1.0 - smoothstep(0.7, 1.6, px));
    float limb = ((1.0 - max(dot(Ng, V), 0.0))*(1.0 - max(dot(Ng, V), 0.0)));
    // on the lit ocean the lines almost vanish (they read as cheap wireframe there); the holo look survives at the limb, on the night side and over land
    float dayWater = water * smoothstep(-0.05, 0.35, ndlG);
    float vis = 0.012 + 0.12 * limb + 0.1 * nightK;
    col += vec3(0.28, 0.72, 1.0) * grid * vis * (0.55 + 0.2 * water + 0.3 * eq) * (1.0 - 0.8 * dayWater * (1.0 - limb));
    float scan = exp(-(((fract(uTime * 0.045) * 2.2 - 1.1 - n.y) / 0.035)*((fract(uTime * 0.045) * 2.2 - 1.1 - n.y) / 0.035)));
    col += vec3(0.2, 0.6, 1.0) * scan * (0.035 + 0.05 * limb);
  }

  float rim = pow(1.0 - max(dot(Ng, V), 0.0), 3.0);
  vec3 atm = mix(vec3(0.15, 0.38, 1.0), vec3(1.0, 0.5, 0.22), smoothstep(0.35, 0.0, abs(ndlG)) * 0.55);
  col += atm * rim * (0.06 + 0.95 * smoothstep(-0.25, 0.5, ndlG)) * 1.4;
  gl_FragColor = vec4(col, 1.0);
}`;

export const CLOUD_FRAG = /* glsl */ `
precision highp float;
varying vec3 vObj; varying vec3 vVP; varying vec3 vVN;
uniform sampler2D tCloud; uniform vec3 uSunV; uniform vec3 uSunO; uniform float uCloudU;
const float PI = 3.14159265;
void main(){
  ${UV_BLOCK}
  float c = textureGrad(tCloud, vec2(uvA.x + uCloudU, uvA.y), gx, gy).r;
  // a second, finer pass drifting at another speed gives the streaks a layered, translucent look; thin cover is dropped rather than dusted
  float c2 = textureGrad(tCloud, vec2(uvA.x * 2.0 + uCloudU * 1.6 + 0.37, uvA.y * 2.0 + 0.11), gx * 2.0, gy * 2.0).r;
  float d = clamp(smoothstep(0.04, 0.8, c) * (0.55 + 0.6 * c2), 0.0, 1.0);
  d = d * d * (3.0 - 2.0 * d);
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
  vec3 north = cross(n, east);
  vec2 sp = vec2(dot(uSunO, east), dot(uSunO, north));
  float cs = textureGrad(tCloud, vec2(uvA.x + uCloudU + sp.x * 0.003, uvA.y + sp.y * 0.006), gx, gy).r;
  float self = clamp(cs - c * 0.6, 0.0, 1.0);
  vec3 Ng = normalize(vVN);
  vec3 V = normalize(-vVP);
  float ndl = dot(Ng, uSunV);
  float lit = smoothstep(-0.2, 0.3, ndl);
  float fres = ((1.0 - max(dot(Ng, V), 0.0))*(1.0 - max(dot(Ng, V), 0.0)));
  vec3 dayC = vec3(1.0, 0.98, 0.95) * (0.26 + 1.55 * max(ndl, 0.0)) * (1.0 - 0.42 * self);
  vec3 nightC = vec3(0.012, 0.018, 0.035);
  vec3 col = mix(nightC, dayC, lit);
  col = mix(col, col * vec3(1.0, 0.7, 0.55) + vec3(0.25, 0.08, 0.02), smoothstep(0.3, 0.0, abs(ndl)) * 0.5);
  float a = d * (0.5 + 0.5 * fres) * 0.78;
  gl_FragColor = vec4(col, a);
}`;

export const ATMO_VERT = /* glsl */ `
varying vec3 vW;
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;

export const ATMO_FRAG = /* glsl */ `
precision highp float;
varying vec3 vW; uniform vec3 uSunW; uniform float uOuter;
void main(){
  vec3 rd = normalize(vW - cameraPosition);
  float tc = dot(-cameraPosition, rd);
  vec3 pc = cameraPosition + rd * tc;
  float b = length(pc);
  float t = clamp((b - 1.0) / (uOuter - 1.0), 0.0, 1.0);
  float g = pow(1.0 - t, 2.8);
  float sf = dot(normalize(pc), uSunW);
  vec3 col = mix(vec3(0.1, 0.3, 0.95), vec3(0.4, 0.68, 1.0), ((1.0 - t)*(1.0 - t)));
  col = mix(col, vec3(1.0, 0.45, 0.18), smoothstep(0.45, 0.0, abs(sf)) * 0.6);
  float lit = smoothstep(-0.4, 0.55, sf);
  gl_FragColor = vec4(col * g * (0.1 + 1.5 * lit), 1.0);
}`;

export const SKY_VERT = /* glsl */ `
varying vec3 vD;
void main(){ vD = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w; }`;

export const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vD; uniform float uTime;
${NOISE}
void main(){
  vec3 d = normalize(vD);
  vec3 col = vec3(0.003, 0.006, 0.014);
  vec3 pl = normalize(vec3(0.35, 0.8, 0.5));
  float mw = exp(-((dot(d, pl) * 3.0)*(dot(d, pl) * 3.0)));
  float dust = vnoise(d * 4.0) * 0.55 + vnoise(d * 9.0) * 0.3 + vnoise(d * 21.0) * 0.15;
  col += vec3(0.045, 0.055, 0.1) * mw * (0.25 + 1.3 * dust);
  col += vec3(0.012, 0.008, 0.02) * smoothstep(0.5, 0.9, vnoise(d * 2.5 + 4.0));
  for (int k = 0; k < 3; k++) {
    float sc = k == 0 ? 55.0 : k == 1 ? 120.0 : 26.0;
    vec3 p = d * sc;
    float px = max(length(vec2(length(dFdx(p)), length(dFdy(p)))), 1e-4);   // pixel footprint in cell units (outside the branch: derivatives)
    vec3 ip = floor(p);
    vec3 fp = p - ip - 0.5;
    float h = hash13(ip + float(k) * 17.0);
    float thr = k == 2 ? 0.985 : 0.968;
    if (h > thr) {
      vec3 off = (vec3(hash13(ip + 1.7), hash13(ip + 5.3), hash13(ip + 9.1)) - 0.5) * 0.6;
      float r = length(fp - off);
      float mag = (h - thr) / (1.0 - thr);
      float tw = 0.85 + 0.15 * sin(uTime * (1.0 + h * 5.0) + h * 80.0);
      vec3 sc2 = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(ip + 3.3));
      // crisp points of widely varying size: the radius is measured in screen pixels (most stars are a 1 px pin-prick, a few reach 2-3 px),
      // anti-aliased over one pixel, with only a faint tight halo on the brightest few so nothing reads as a soft blob
      float rad = px * (0.55 + (k == 2 ? 1.5 : 1.0) * 1.7 * mag * mag);
      float core = 1.0 - smoothstep(rad - px * 0.5, rad + px * 0.5, r);
      float halo = exp(-r * r / max(rad * rad * 5.0, 1e-6)) * 0.12 * mag;
      col += sc2 * (core * (0.5 + mag * 1.3) + halo) * tw * (k == 1 ? 0.75 : 1.0);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export const MOON_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vVN;
uniform sampler2D tMoon; uniform vec3 uSunV;
void main(){
  vec3 m = texture2D(tMoon, vUv).rgb;
  m = m * m;
  m = vec3(dot(m, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.99, 0.97);
  float ndl = dot(normalize(vVN), uSunV);
  vec3 col = m * (vec3(1.0, 0.96, 0.9) * 2.2 * smoothstep(-0.03, 0.2, ndl) * max(ndl, 0.0) + vec3(0.02, 0.025, 0.045));
  float rim = pow(1.0 - max(normalize(vVN).z, 0.0), 3.0);
  col += vec3(0.38, 0.4, 0.55) * rim * 0.16;
  gl_FragColor = vec4(col, 1.0);
}`;
export const MOON_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vVN;
void main(){ vUv = uv; vVN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** additive pin parts: mode 0 ground ripple / disc, mode 1 vertical beam */
export const PIN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const PIN_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform vec3 uCol; uniform float uMode; uniform float uPulse; uniform float uAlpha;
void main(){
  float a;
  if (uMode < 0.5) {
    float r = length(vUv - 0.5) * 2.0;
    float disc = exp(-r * r * 5.0);
    float ring = smoothstep(0.1, 0.0, abs(r - mix(0.35, 1.0, uPulse))) * (1.0 - uPulse);
    float ring2 = smoothstep(0.06, 0.0, abs(r - 0.78)) * 0.55;
    vec2 q = vUv - 0.5;
    float ang = atan(q.y, q.x) * 0.15915494;
    float dashR = smoothstep(0.045, 0.0, abs(r - 0.56)) * step(0.5, fract(ang * 16.0 + uPulse * 2.0)) * 0.8;
    float core = smoothstep(0.17, 0.0, r) * 1.1;
    a = (disc * 0.8 + ring * 1.4 + ring2 + dashR + core) * step(r, 1.0);
  } else {
    float y = vUv.y;
    // vertical light beam: bright at the foot, fading up to the badge, with a slow upward shimmer
    a = pow(1.0 - y, 1.3) * (0.5 + 0.5 * smoothstep(0.0, 0.06, y)) * 1.5;
    a *= 0.82 + 0.18 * sin(y * 36.0 - uPulse * 26.0);
  }
  gl_FragColor = vec4(uCol * a * uAlpha, a * uAlpha);
}`;

export const ARC_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const ARC_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform vec3 uCol; uniform float uTime; uniform float uDone; uniform float uAlpha;
void main(){
  float edge = 1.0;
  float dash = smoothstep(0.35, 0.55, fract(vUv.x * 46.0 - uTime * 0.7));
  float a = mix(dash * 0.75 + 0.15, 1.0, uDone) * edge * uAlpha;
  gl_FragColor = vec4(uCol * a, a);
}`;
