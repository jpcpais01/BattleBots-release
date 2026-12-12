/**
 * Shared bot shader (DESIGN §5.1): MeshStandardMaterial extended via onBeforeCompile.
 *
 * Per vertex:   aMat  = material id + variant, aEdge = edge/curvature (-1 cavity .. 1 bevel)
 * Per fragment: palette per material id, box-mapped procedural detail (panel seams, scratches,
 *               grain, cracks, hex vents), edge wear revealing bare metal, cavity grime/AO, rust.
 * Damage:       uDamage (0..1) + ring buffer of recent hit points in part space -> vertex dents,
 *               per-pixel dent normals, scorch, hot cracks, emissive flicker, hit flash, rim.
 *
 * Every mesh gets its own material instance (own damage/hit/seed uniforms) but ALL instances share
 * one compiled program (customProgramCacheKey), and palette uniforms are shared per livery.
 */
import { Color, MeshStandardMaterial, Texture, Uniform, Vector3, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import type { Livery } from '../../bots/data/types';
import { generateDetailTextures, type DetailTextures } from './detailTex';
import { DECAL_COLS, DECAL_ROWS, getDecalTexture } from './decalTex';

export const HIT_MAX = 6;

/** Uniforms shared by every bot material (set once per frame / scene). */
export const botGlobals = {
  uTime: new Uniform(0),
  uRim: new Uniform(new Color(0.35, 0.6, 1.0).multiplyScalar(0.35)),
  uDetail: new Uniform<Texture | null>(null),
  uDetail2: new Uniform<Texture | null>(null),
  uDecal: new Uniform<Texture | null>(null),
};

let detailTex: DetailTextures | null = null;

/** Generates the shared detail textures (idempotent). Call during boot. */
export function initBotMaterials(): DetailTextures {
  if (!detailTex) {
    detailTex = generateDetailTextures();
    botGlobals.uDetail.value = detailTex.detail;
    botGlobals.uDetail2.value = detailTex.detail2;
    botGlobals.uDecal.value = getDecalTexture();
  }
  return detailTex;
}

/** Low tier: skip the derivative bump + two extra detail fetches (phones with weak GPUs). */
let liteMode = false;
const liveHandles = new Set<{ applyLite(): void }>();
export function setBotLite(on: boolean): void {
  if (liteMode === on) return;
  liteMode = on;
  for (const h of liveHandles) h.applyLite();
}

export function setBotTime(t: number): void {
  botGlobals.uTime.value = t;
}

/** Scene-wide rim light tint/strength (silhouette readability). */
export function setBotRim(color: number, strength: number): void {
  (botGlobals.uRim.value as Color).set(color).multiplyScalar(strength);
}

interface PaletteUniforms {
  uPalC: Uniform<Vector3[]>;
  uPalM: Uniform<Vector4[]>;
  uLiv: Uniform<Vector4>;
  uBlk: Uniform<Vector4>;
}

const paletteCache = new Map<string, PaletteUniforms>();

function liveryKey(l: Livery): string {
  return [l.primary, l.secondary, l.metal, l.dark, l.emissive, l.emissive2, l.glass, l.paintRough, l.paintMetal, l.secRough, l.secMetal, l.rust, l.glow, l.detailScale ?? 1, l.rim ?? 1, l.block ?? 0, l.blockColor ?? 0].join('|');
}

function paletteFor(l: Livery): PaletteUniforms {
  const key = liveryKey(l);
  let p = paletteCache.get(key);
  if (p) return p;
  const c = (h: number): Vector3 => {
    const col = new Color(h);
    return new Vector3(col.r, col.g, col.b);
  };
  p = {
    uPalC: new Uniform([c(l.primary), c(l.secondary), c(l.metal), c(l.dark), c(l.emissive), c(l.glass), c(l.emissive2), c(0x6a2c10)]),
    uPalM: new Uniform([
      new Vector4(l.paintRough, l.paintMetal, 1.0, 0),
      new Vector4(l.secRough, l.secMetal, 0.9, 0),
      new Vector4(0.3, 1.0, 0, 0),
      new Vector4(0.6, 0.5, 0.35, 0),
      new Vector4(0.5, 0.0, 0, 0),
      new Vector4(0.05, 0.0, 0, 0),
      new Vector4(0, 0, 0, 0),
      new Vector4(0, 0, 0, 0),
    ]),
    uLiv: new Uniform(new Vector4(l.rust, l.glow, l.detailScale ?? 1, l.rim ?? 1)),
    uBlk: new Uniform(((): Vector4 => {
      const bc = new Color(l.blockColor ?? l.secondary);
      return new Vector4(bc.r, bc.g, bc.b, l.block ?? 0);
    })()),
  };
  paletteCache.set(key, p);
  return p;
}

// ------------------------------------------------------------------------------------------------
// GLSL
// ------------------------------------------------------------------------------------------------

const VERT_PARS = /* glsl */ `
attribute float aMat;
attribute float aEdge;
attribute vec4 aDec;
attribute float aOcc;
varying float vOcc;
varying vec4 vDec;
uniform vec4 uHitP[HIT_N];
uniform vec4 uHitS[HIT_N];
uniform float uHitCount;
varying vec4 vA;
varying vec4 vB;
varying vec3 vN0;
varying vec3 vN1;
varying vec3 vN2;
`;

const VERT_BEGIN = /* glsl */ `
vec3 transformed = vec3( position );
vA = vec4( position, aEdge );
vB = vec4( normal, aMat );
vDec = aDec;
vOcc = aOcc;
vN0 = normalMatrix[0];
vN1 = normalMatrix[1];
vN2 = normalMatrix[2];
#ifndef BOT_SKINNED
for ( int i = 0; i < HIT_N; i ++ ) {
  if ( i >= int( uHitCount ) ) break;
  float dep = uHitS[ i ].x;
  vec3 dv = position - uHitP[ i ].xyz;
  float rr = uHitP[ i ].w;
  transformed -= normal * dep * exp( - dot( dv, dv ) / ( rr * rr ) );
}
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uDetail;
uniform sampler2D uDetail2;
uniform sampler2D uDecal;
varying vec4 vDec;
uniform vec3 uPalC[8];
uniform vec4 uPalM[8];
uniform vec4 uLiv;
uniform vec4 uBlk;
varying float vOcc;
uniform vec3 uSeed;
uniform float uDamage;
uniform float uFlash;
uniform float uTime;
uniform vec3 uRim;
uniform vec4 uHitP[HIT_N];
uniform vec4 uHitS[HIT_N];
uniform float uHitCount;
varying vec4 vA;
varying vec4 vB;
varying vec3 vN0;
varying vec3 vN1;
varying vec3 vN2;

float bbHash( float n ) { return fract( sin( n ) * 43758.5453123 ); }
float bbVN( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = bbHash( i.x + i.y * 57.0 ), b = bbHash( i.x + 1.0 + i.y * 57.0 );
  float c = bbHash( i.x + ( i.y + 1.0 ) * 57.0 ), d = bbHash( i.x + 1.0 + ( i.y + 1.0 ) * 57.0 );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}

// dominant-axis box mapping; returns uv, selects plane by object-space normal
// The projection onto the dominant axis plane compresses distances along the face's tilt direction by the dominant normal
// component, which smeared the texture on raked / tilted plates; stretching the coordinate back by 1/c along the tilt
// direction restores a uniform texel density on any flat face (and stays continuous on curved ones).
vec2 bbBoxUV( vec3 p, vec3 n ) {
  vec3 a = abs( n );
  vec2 uv; vec2 g; float c;
  if ( a.y >= a.x && a.y >= a.z ) { uv = p.xz; g = n.xz; c = a.y; }
  else if ( a.x >= a.z ) { uv = p.zy; g = n.zy; c = a.x; }
  else { uv = p.xy; g = n.xy; c = a.z; }
  vec2 gh = g / max( length( g ), 1e-4 );
  return uv + gh * ( dot( uv, gh ) * ( 1.0 / max( c, 0.58 ) - 1.0 ) );
}

vec3 bbBump( vec3 vp, vec3 n, float h, float k ) {
  vec3 sx = normalize( dFdx( vp ) );
  vec3 sy = normalize( dFdy( vp ) );
  vec3 r1 = cross( sy, n );
  vec3 r2 = cross( n, sx );
  float det = dot( sx, r1 );
  vec3 grad = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) * k;
  return normalize( abs( det ) * n - grad );
}
`;

// Evaluated in place of <color_fragment>: sets diffuseColor, myRough, myMetal, myEmissive, ao, bumpH
const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
float bbCode = vB.w;
float bbId = floor( bbCode );
int bbI = int( bbId );
float bbVar = floor( ( bbCode - bbId - 0.05 ) / 0.15 + 0.5 );
vec3 bbP = vA.xyz;
vec3 bbN = normalize( vB.xyz );
vec2 bbUV = bbBoxUV( bbP + uSeed, bbN ) * uLiv.z;
vec4 d1 = texture2D( uDetail, bbUV * 1.15 );
// texel footprint: high-frequency damage terms (bump, bare-steel glints, flakes) fade out as detail drops below a pixel
vec2 bbFw = fwidth( bbUV );
float bbAA = 1.0 - smoothstep( 0.0026, 0.012, max( bbFw.x, bbFw.y ) );
// finer cut-off for the hashed / stepped micro-detail (breach PCB traces, nodes, wires, arcs, flakes; 22-190 cells per UV unit):
// gone once a cell is only a few pixels wide, so minified damaged bots never shimmer into pink/black speckle
float bbAAT = 1.0 - smoothstep( 0.0011, 0.0045, max( bbFw.x, bbFw.y ) );
#ifdef BOT_LITE
vec4 d1b = d1.brga;
vec4 e1 = d1.agbr;
#else
vec4 d1b = texture2D( uDetail, bbUV.yx * 0.37 + 0.31 );
vec4 e1 = texture2D( uDetail2, bbUV * 2.3 );
#endif
float edgeV = vA.w;
float edgePos = max( edgeV, 0.0 );
float cav = max( -edgeV, 0.0 );
float rustAmt = uLiv.x;

vec3 base = uPalC[ bbI ];
float myRough = uPalM[ bbI ].x;
float myMetal = uPalM[ bbI ].y;
float wearAmt = uPalM[ bbI ].z;
vec3 myEmissive = vec3( 0.0 );
float bumpH = 0.0;
float ao = 1.0 - 0.6 * cav;
float isPaint = step( bbId, 1.5 );
float grainV = d1.r * 0.6 + d1b.r * 0.4;
float bbCoat = 0.0;
float bbFlake = 0.0;

// ---- near-black paint (graphite / carbon / gunmetal armour): lift it to a readable charcoal and make it reflective, otherwise big
// dark slabs render as flat black holes. The sheen comes from the environment reflection on a smoother, more metallic surface.
if ( bbI <= 1 ) {
  float dLum = dot( base, vec3( 0.3, 0.59, 0.11 ) );
  float dark = 1.0 - smoothstep( 0.0, 0.07, dLum );
  base += vec3( 0.026, 0.029, 0.036 ) * dark;
  myRough = mix( myRough, min( myRough, 0.34 ), dark );
  myMetal = mix( myMetal, max( myMetal, 0.7 ), dark );
}
// ---- paint variants
if ( bbI <= 1 ) {
  if ( bbVar > 0.5 && bbVar < 1.5 ) {
    // hazard stripes: alternate paint and dark along a diagonal
    float st = step( 0.5, fract( ( bbUV.x + bbUV.y ) * 4.2 ) );
    base = mix( base, uPalC[ 3 ] * 1.1, st );
    myMetal = mix( myMetal, 0.2, st );
  } else if ( bbVar > 1.5 && bbVar < 2.5 ) {
    // carbon twill
    vec2 w = bbUV * 70.0;
    float tw = 0.5 + 0.5 * sin( w.x + sin( w.y ) * 1.6 ) * sin( w.y - sin( w.x ) * 1.6 );
    base = uPalC[ 3 ] * ( 0.7 + 0.8 * tw );
    myRough = 0.26 + 0.16 * tw;
    myMetal = 0.2;
    bumpH += tw * 0.08;
  } else if ( bbVar > 2.5 ) {
    myRough = min( 1.0, myRough + 0.3 );
    myMetal *= 0.5;
  }
}

// ---- colour blocking: a share of the paint PANELS (the same cells the seams outline, via the per-panel tone) wear the block colour,
// so the second tone follows panel edges instead of random cells. Satin finish, slightly darker than the base paint.
float blockM = 0.0;
if ( bbI == 0 && bbVar < 0.5 && uBlk.w > 0.001 ) {
  blockM = step( 0.68 - 0.36 * uBlk.w, d1.a + 0.04 * ( bbHash( floor( uSeed.z * 7.0 ) ) - 0.5 ) ) * ( 1.0 - 0.7 * smoothstep( 0.35, 0.8, d1.b ) );
  base = mix( base, uBlk.rgb * ( 0.92 + 0.16 * d1.r ), blockM );
  myRough = mix( myRough, min( 0.7, myRough + 0.16 ), blockM );
  myMetal = mix( myMetal, myMetal * 0.7, blockM );
}

// ---- other ids
if ( bbI == 2 ) {
  if ( bbVar > 0.5 && bbVar < 1.5 ) { myRough = 0.3 + 0.16 * e1.a; }
  else if ( bbVar > 1.5 && bbVar < 2.5 ) { base *= vec3( 1.0, 0.62, 0.38 ); myRough = 0.28; }
  myRough += ( grainV - 0.5 ) * 0.1;
} else if ( bbI == 3 ) {
  if ( bbVar > 0.5 && bbVar < 1.5 ) { myRough = 0.92; myMetal = 0.0; base *= 0.8; }
  else if ( bbVar > 1.5 && bbVar < 2.5 ) { base = mix( base, uPalC[ 7 ], 0.6 ); }
  else {
    // gunmetal frame: a blued-steel tint over the near-black livery colour, brushed (stretched grain) and subtly mottled so the
    // mechanical layer reads as metal under the painted armour instead of a flat black hole
#ifdef BOT_LITE
    float brush = grainV;
#else
    float brush = bbVN( vec2( bbUV.x * 90.0, bbUV.y * 6.0 ) ) * 0.6 + bbVN( vec2( bbUV.y * 90.0, bbUV.x * 6.0 ) ) * 0.4;
#endif
    base = mix( base, uPalC[ 2 ] * vec3( 0.62, 0.66, 0.74 ), 0.2 + 0.1 * brush );
    myRough = 0.36 + 0.2 * brush + ( grainV - 0.5 ) * 0.1;
    myMetal = 0.9;
    bumpH += ( brush - 0.5 ) * 0.07;
  }
} else if ( bbI == 4 ) {
  vec3 ec = bbVar > 0.5 ? uPalC[ 6 ] : uPalC[ 4 ];
  float pulse = 0.9 + 0.1 * sin( uTime * 3.0 + bbP.y * 6.0 + uSeed.x * 9.0 );
  float dmgFlick = smoothstep( 0.45, 0.9, uDamage );
  float fl = mix( 1.0, step( 0.3, bbHash( floor( uTime * 14.0 ) + uSeed.y * 37.0 + floor( bbP.y * 3.0 ) ) ) * 0.9 + 0.1, dmgFlick );
  float dead = smoothstep( 0.82, 1.0, uDamage ) * 0.75;
  myEmissive = ec * uLiv.y * pulse * fl * ( 1.0 - dead );
  if ( bbVar > 0.5 ) {
    // secondary glow (coils / strips): keep it saturated - normalise to the hue, push the dominant channel apart from the others
    // and cap the peak so the core does not clip to white-mint under tone mapping / bloom
    float ecM = max( max( ec.r, ec.g ), ec.b );
    vec3 ecH = pow( ec / max( ecM, 1e-3 ), vec3( 1.75 ) );
    myEmissive = ecH * min( uLiv.y * 0.4, 0.8 ) * pulse * fl * ( 1.0 - dead );
    // variant 2: limb coils burn at half strength so the shoulder towers / chest reactor stay the focal glow
    if ( bbVar > 1.5 ) myEmissive *= 0.5;
  }
  base = ec * 0.12;
  myRough = 0.35;
  myMetal = 0.0;
} else if ( bbI == 5 ) {
  base = uPalC[ 5 ];
  if ( bbVar > 0.5 && bbVar < 1.5 ) {
    // energy cell: single-hue plasma (the emissive colour only): banded density, a brighter turbulent core and thin hot filaments
    vec2 pq = vec2( bbP.x * 9.0 + bbP.z * 7.0, bbP.y * 14.0 - uTime * 1.6 ) + uSeed.xz * 5.0;
    float turb = bbVN( pq ) * 0.6 + bbVN( pq * 2.1 + 3.0 ) * 0.4;
    float bands = 0.5 + 0.5 * sin( bbP.y * 30.0 - uTime * 2.6 + turb * 3.0 + uSeed.z * 6.0 );
    float plasma = clamp( 0.25 + 0.55 * bands + 0.45 * turb, 0.0, 1.0 );
    float fil = ( 1.0 - smoothstep( 0.0, 0.1, abs( turb - 0.5 ) - 0.012 ) ) * 0.5;
    vec3 cellC = uPalC[ 4 ];
    myEmissive = cellC * uLiv.y * 0.42 * ( 0.35 + 0.85 * plasma ) + mix( cellC, vec3( 1.0 ), 0.55 ) * uLiv.y * 0.3 * fil;
    myRough = 0.12;
    base *= 0.5;
  }
}

// ---- decals / stencils: ink overlay from the atlas, tinted by the ink selector, then worn with the rest of the surface
float decA = 0.0;
if ( vDec.z > 0.5 ) {
  float dcell = floor( vDec.z + 0.5 );
  float dcol = mod( dcell, float( DEC_COLS ) );
  float drow = floor( dcell / float( DEC_COLS ) );
  vec2 duv = vec2( ( dcol + clamp( vDec.x, 0.002, 0.998 ) ) / float( DEC_COLS ), 1.0 - ( drow + 1.0 - clamp( vDec.y, 0.002, 0.998 ) ) / float( DEC_ROWS ) );
  decA = texture2D( uDecal, duv ).a;
  // the ink gets chipped away with the paint it sits on
  decA *= 1.0 - 0.55 * smoothstep( 0.35, 0.9, d1b.r * 0.6 + d1.r * 0.4 + d1.g * 0.3 );
  float ink = vDec.w;
  vec3 inkC = ink < 0.5 ? uPalC[ 3 ] * 1.2 : ink < 1.5 ? vec3( 0.92, 0.93, 0.9 ) : ink < 2.5 ? uPalC[ 1 ] : ink < 3.5 ? uPalC[ 0 ] : uPalC[ 4 ];
  if ( ink > 3.5 ) {
    myEmissive += inkC * uLiv.y * 0.9 * decA;
    base = mix( base, inkC * 0.15, decA );
  } else {
    base = mix( base, inkC, decA );
    myMetal = mix( myMetal, 0.0, decA );
    myRough = mix( myRough, 0.5, decA );
  }
  bumpH += decA * 0.12;
}

// ---- damage locality: a broad field around the recent hit points (damage tells where the fight happened, not a uniform skin)
float loc = 0.0;
if ( uHitCount > 0.5 ) {
  for ( int i = 0; i < HIT_N; i ++ ) {
    if ( i >= int( uHitCount ) ) break;
    vec3 ld = bbP - uHitP[ i ].xyz;
    float lr = uHitP[ i ].w;
    loc += exp( - dot( ld, ld ) / ( lr * lr * 16.0 ) ) * ( 0.55 + 0.45 * min( 1.0, uHitS[ i ].y * 1.4 ) );
  }
  loc = clamp( loc, 0.0, 1.0 );
}
// a heavily damaged part is battered all over, but still worst where it was hit
float spread = smoothstep( 0.55, 1.0, uDamage );
float locW = clamp( loc + spread * 0.55, 0.0, 1.0 );

// livery reference for the retention floor at the end of the damage stage (a wrecked bot must still read as its maker's colour)
vec3 paintRef = base;
// ---- wear: edge chipping + scratches reveal bare metal
// visual damage rises fast at first (a bot at 40% already looks beaten up) and saturates toward 100%
float dv = pow( clamp( uDamage, 0.0, 1.0 ), 0.62 );
float edgeW = edgePos * ( 0.55 + 0.9 * grainV ) + ( d1.g - 0.35 ) * 0.1;
float chip = smoothstep( 0.62 - 0.2 * dv, 1.05 - 0.15 * dv, edgeW );
// scratches: few, thin, mostly on the worst-hit areas
float scrM = smoothstep( 0.76 - 0.06 * dv, 0.95, d1.g ) * ( 0.1 + dv * 0.5 ) * mix( 0.15, 1.0, locW );
float wearMask = clamp( chip * mix( 0.4, 1.0, locW ) + scrM * 0.55, 0.0, 1.0 ) * clamp( wearAmt + dv * 0.45 * locW, 0.0, 1.0 );
if ( bbI <= 3 ) {
  // chipped paint shows dull dark primer; bare steel only right on the edges and in scratch cores (dim, rough enough not to glitter)
  float steelM = smoothstep( 0.62, 1.0, wearMask ) * clamp( edgePos * 1.8 + scrM * 1.4, 0.0, 1.0 );
  vec3 under = mix( vec3( 0.12, 0.105, 0.095 ) * ( 0.7 + 0.6 * grainV ), uPalC[ 2 ] * 0.5, steelM );
  base = mix( base, under, wearMask );
  myMetal = mix( myMetal, mix( 0.2, 0.6, steelM ), wearMask );
  myRough = mix( myRough, mix( 0.82, mix( 0.74, 0.6 + grainV * 0.12, bbAA ), steelM ), wearMask );
}
// thin bright paint edge: a catch-light line on every bevel
// distance-stable: driven by the baked edge attribute (not texture detail), so it survives at broadcast range
float edgeK = smoothstep( 0.18, 0.85, edgePos );
base *= 1.0 + 0.3 * edgePos * isPaint + 0.34 * edgeK * ( isPaint + 0.4 * ( 1.0 - isPaint ) * step( bbId, 3.5 ) );
base = mix( base, mix( base, uPalC[ 2 ] * 0.9, 0.35 ), edgeK * isPaint * 0.5 );
// polished bevels: a sharp, glossier catch-light along every paint edge (specular breakup against the broad panel faces)
myRough = mix( myRough, 0.16, clamp( edgePos * 1.3, 0.0, 1.0 ) * isPaint * 0.55 );
// baked occlusion from the local geometry (inner corners, gaps under plates, between greebles): darkens colour AND ambient light
float bkOcc = vOcc;
if ( bbI <= 3 ) base *= 1.0 - 0.62 * bkOcc - 0.2 * cav;
ao *= 1.0 - 0.86 * bkOcc;
myRough = mix( myRough, 0.9, bkOcc * 0.3 );
// large-scale paint tone drift (sun-bleach / polish patches) and spray falloff, so no panel is one flat colour
#ifndef BOT_LITE
{
  float macro = bbVN( bbP.xy * 3.1 + bbP.z * 1.7 + uSeed.xy * 5.0 ) * 0.6 + bbVN( bbP.zy * 6.3 + uSeed.zx * 7.0 ) * 0.4;
  base *= mix( 1.0, 0.8 + 0.4 * macro, isPaint );
  myRough = clamp( myRough + ( macro - 0.5 ) * 0.16 * isPaint, 0.04, 1.0 );
}
#endif

// ---- panel seams + per-panel tone + soft groove AO (paint / dark)
float seamCore = smoothstep( 0.62, 0.95, d1.b );
float seamSoft = smoothstep( 0.05, 0.62, d1.b );
if ( bbI <= 1 && bbVar < 0.5 ) {
  base *= 0.9 + 0.2 * d1.a;
  myRough = clamp( myRough + ( d1.a - 0.5 ) * 0.14, 0.04, 1.0 );
}
if ( bbI <= 3 ) {
  base *= 1.0 - 0.55 * seamCore;
  ao *= 1.0 - 0.3 * seamSoft;
  bumpH -= seamCore * 0.9 + seamSoft * 0.1;
}
bumpH += ( d1.g * 0.2 * ( 0.3 + 0.35 * uDamage ) + ( grainV - 0.5 ) * 0.06 ) * mix( 0.35, 1.0, bbAA );

// ---- grime + rust
float blotch = smoothstep( 0.4, 0.85, d1b.r * 0.7 + d1.r * 0.5 );
float streak = e1.g;
// vertical drip / run-off streaks (part Y is gravity for limbs and torso), strongest below edges and in crevices
#ifdef BOT_LITE
float drip = 0.0;
#else
float drip = pow( bbVN( vec2( ( bbP.x + bbP.z * 0.7 ) * 48.0 + uSeed.x * 11.0, bbP.y * 2.6 + uSeed.y * 5.0 ) ), 3.0 ) * ( 0.25 + 0.75 * bbVN( bbP.xy * 5.0 + uSeed.zx * 3.0 ) );
#endif
float grime = clamp( cav * 0.9 + blotch * ( 0.05 + rustAmt * 0.6 ) + streak * 0.25 * ( 0.3 + rustAmt ) + drip * ( 0.22 + rustAmt * 0.5 ), 0.0, 1.0 ) * ( bbI == 2 ? 0.4 : 1.0 );
if ( bbI <= 3 ) {
  base = mix( base, base * vec3( 0.28, 0.25, 0.22 ), grime * 0.55 );
  myRough = mix( myRough, 0.92, grime * 0.5 );
  float rustM = smoothstep( 0.52, 0.8, d1b.r * 0.6 + d1.r * 0.45 + edgePos * 0.25 + cav * 0.3 ) * rustAmt;
  if ( bbI == 2 && bbVar > 2.5 ) rustM = max( rustM, 0.8 );
  base = mix( base, uPalC[ 7 ] * ( 0.7 + 0.8 * grainV ), rustM );
  myMetal = mix( myMetal, 0.25, rustM );
  myRough = mix( myRough, 0.85, rustM );
}

// ---- damage visuals (part wide)
float dmg = dv;
float dentSum = 0.0;
float bbHole = 0.0;
float scorch = 0.0;
float heat = 0.0;
if ( dmg > 0.001 || uHitCount > 0.5 ) {
  // soot: a few large, low-frequency scorch patches (growing with damage, centred on where the fight landed) with a brown heat-tinted rim
  float sootLo = bbVN( bbUV * 2.1 + uSeed.xy * 9.0 ) * 0.6 + bbVN( bbUV * 4.6 + uSeed.zx * 4.0 ) * 0.28 + d1b.r * 0.12;
  float sootF = sootLo + 0.2 * locW + 0.1 * dmg;
  float sootThr = 1.2 - 0.5 * pow( dmg, 1.05 );
  float soot = smoothstep( sootThr, sootThr + 0.1, sootF );
  float sootRim = smoothstep( sootThr - 0.1, sootThr, sootF ) * ( 1.0 - soot );
  if ( bbI <= 3 ) {
    base *= 1.0 - 0.1 * dmg;
    // soot is black-brown (never copper): the rim is a muted warm-grey darkening, the core a dull brown-black
    base = mix( base, base * vec3( 0.5, 0.42, 0.36 ), sootRim * 0.7 );
    base = mix( base, vec3( 0.05, 0.04, 0.034 ), soot * 0.72 );
    myRough = mix( myRough, 0.92, soot * 0.8 );
    myMetal = mix( myMetal, 0.12, soot * 0.7 );
  }
  // per hit: dent (done in normal stage), scorch, heat
  for ( int i = 0; i < HIT_N; i ++ ) {
    if ( i >= int( uHitCount ) ) break;
    vec3 dv = bbP - uHitP[ i ].xyz;
    float rr = uHitP[ i ].w;
    float q = exp( - dot( dv, dv ) / ( rr * rr ) );
    float qs = exp( - dot( dv, dv ) / ( rr * rr * 2.6 ) );
    dentSum += uHitS[ i ].x * q;
    scorch += uHitS[ i ].y * qs;
    heat += uHitS[ i ].z * qs;
  }
  scorch = clamp( scorch, 0.0, 1.0 );
  // cracks: only in regions (grows with damage) and around hits; dark lines first, hot glow when nearly destroyed
  {
    vec4 e1c = texture2D( uDetail2, bbUV * 0.85 + 0.17 );
    float regN = d1.r * 0.5 + d1b.r * 0.5 + ( e1.g - 0.5 ) * 0.2;
    float thr = 1.2 - dmg * 0.62;
    float region = max( smoothstep( thr, thr + 0.1, regN ), clamp( scorch * 1.4, 0.0, 1.0 ) );
    float crack = smoothstep( 0.52, 0.9, e1c.r ) * region * smoothstep( 0.2, 0.46, max( dmg, scorch * 0.8 ) ) * clamp( loc * 1.5 + spread * 0.5, 0.0, 1.0 );
    float flick = 0.75 + 0.25 * sin( uTime * 11.0 + bbP.x * 17.0 + bbP.z * 13.0 ) * sin( uTime * 7.3 + bbP.y * 19.0 );
    if ( bbI <= 3 ) {
      base = mix( base, vec3( 0.01 ), crack * 0.8 * mix( 0.45, 1.0, bbAA ) );
      // hot glow lives only in the thin cracks and only right after a hit (heat decays in ~1.5 s); a wrecked part keeps a dim ember
      float hotC = min( heat, 1.0 );
      myEmissive += vec3( 1.0, 0.3, 0.06 ) * crack * ( hotC * 0.8 + 0.04 * smoothstep( 0.85, 1.0, uDamage ) ) * flick * bbAA * clamp( loc * 1.8 + 0.1, 0.0, 1.0 );
      bumpH -= crack * 0.7;
    }
  }
  // ---- torn plating: ragged breaches near the hits (and on wrecked parts) with a bright torn rim and exposed internals:
  // dark cavity, PCB traces, glowing nodes that arc, wire bundles
  if ( bbI <= 3 && uDamage > 0.62 ) {
    vec2 bq = bbUV * 5.5 + uSeed.zx * 5.0;
    float nzB = bbVN( bq ) * 0.72 + bbVN( bq * 2.3 + 7.0 ) * 0.28;
    float regB = clamp( loc * 1.25 + spread * 0.3, 0.0, 1.0 );
    float FB = nzB * 0.85 + regB * 0.3;
    float thrB = 1.045 - smoothstep( 0.62, 1.0, uDamage ) * 0.1;
    float breach = smoothstep( thrB, thrB + 0.025, FB );
    float rimB = smoothstep( thrB - 0.07, thrB, FB ) * ( 1.0 - breach );
    if ( breach > 0.001 || rimB > 0.001 ) {
      vec2 gB = bbUV * 22.0 + uSeed.xy * 7.0;
      vec2 cellB = floor( gB );
      float hB = bbHash( cellB.x * 17.0 + cellB.y * 131.0 + uSeed.z * 29.0 );
      float trace = max( step( 0.9, fract( gB.x + floor( gB.y ) * 0.37 ) ), step( 0.9, fract( gB.y + floor( gB.x * 0.5 ) * 0.21 ) ) ) * bbAAT;
      float nodeB = step( 0.93, hB ) * smoothstep( 0.4, 0.15, length( fract( gB ) - 0.5 ) ) * bbAAT;
      float wireW = bbUV.x * 9.0 + sin( bbUV.y * 11.0 + uSeed.x * 6.0 ) * 0.45;
      float wire = smoothstep( 0.2, 0.0, abs( fract( wireW ) - 0.5 ) - 0.2 ) * step( 0.55, bbHash( floor( wireW ) + uSeed.y * 13.0 ) ) * bbAAT;
      vec3 wireC = mix( vec3( 0.55, 0.06, 0.04 ), vec3( 0.04, 0.12, 0.5 ), step( 0.5, bbHash( floor( wireW ) * 3.1 ) ) );
      float arc = step( 0.95, bbHash( floor( uTime * 9.0 ) * 1.7 + hB * 40.0 ) ) * step( 0.86, hB ) * bbAAT;
      vec3 inner = vec3( 0.012, 0.012, 0.015 ) + wireC * wire * 0.4 + uPalC[ 4 ] * 0.05 * trace;
      // torn rim: bright bare metal, hot when freshly hit
      vec3 rimCol = mix( uPalC[ 2 ] * 0.32, vec3( 0.05, 0.04, 0.035 ), 0.4 + 0.3 * grainV );
      base = mix( base, rimCol * 0.7, rimB * 0.8 );
      myMetal = mix( myMetal, 0.5, rimB );
      myRough = mix( myRough, 0.66, rimB );
      base = mix( base, inner, breach );
      myMetal = mix( myMetal, 0.35, breach );
      myRough = mix( myRough, 0.62, breach );
      bbHole = max( bbHole, breach );
      myEmissive = mix( myEmissive, vec3( 0.0 ), breach * 0.7 );
      myEmissive += uPalC[ 4 ] * nodeB * breach * ( 0.8 + 0.5 * sin( uTime * 5.0 + hB * 30.0 ) ) * 0.35;
      myEmissive += vec3( 0.5, 0.8, 1.0 ) * arc * breach * 1.2;
      myEmissive += vec3( 1.0, 0.3, 0.05 ) * rimB * min( heat, 1.0 ) * 0.6;
      ao *= 1.0 - breach * 0.85;
      bumpH += rimB * 0.9 - breach * 1.6;
    }
  }
  heat = min( heat, 1.0 );
  if ( bbI <= 3 ) {
    float sc = scorch * ( 0.55 + 0.45 * d1b.r );
    base = mix( base, vec3( 0.04, 0.034, 0.03 ), sc * 0.85 );
    myRough = mix( myRough, 0.9, sc );
    // freshly struck metal: a small deep-orange afterglow right at the impact, gone within ~1.5 s (no broad glow over the part)
    myEmissive += vec3( 1.0, 0.28, 0.05 ) * heat * heat * ( 0.25 + 0.5 * e1.r ) * 0.45;
    // dents: darkened, scuffed bare metal in the hollow
    float dentM = clamp( dentSum * 14.0, 0.0, 0.6 );
    base *= 1.0 - 0.45 * dentM;
    myRough = mix( myRough, 0.7, dentM * 0.5 );
    myMetal = mix( myMetal, min( myMetal, 0.5 ), dentM );
  }
  ao *= 1.0 - clamp( dentSum * 12.0, 0.0, 0.5 );
}
// ---- staged PANEL damage: the BSP panel tone (d1.a, constant per seam-outlined cell) is a stable panel id, so whole plates change state:
// >=15% panels char, >=30% start crumpling, >=50% plates are GONE (dark frame + glowing guts beneath, torn lip at the seams),
// >=75% more plates missing / bent open. Thresholds only grow with damage, so a plate that left never comes back (no reshuffle).
float bbMiss = 0.0;
float bbCoatK = 1.0;
if ( bbI <= 1 && uDamage > 0.12 ) {
  // fixed mip so a panel id is not smeared into noise at broadcast distance
  float pTone = textureLod( uDetail, bbUV * 1.15, 1.6 ).a;
  float pid = floor( pTone * 255.0 + 0.5 );
  float h1 = bbHash( pid * 1.731 + uSeed.x * 53.0 );
  float h2 = bbHash( pid * 3.917 + uSeed.y * 41.0 + 7.0 );
  float h3 = bbHash( pid * 5.233 + uSeed.z * 29.0 + 13.0 );
  float h4 = bbHash( pid * 7.411 + uSeed.x * 17.0 + 29.0 );
  float dd = uDamage;
  float sChar = smoothstep( 0.1, 0.45, dd );
  float sDent = smoothstep( 0.18, 0.55, dd );
  float sMiss = smoothstep( 0.3, 0.72, dd );
  float sBent = smoothstep( 0.5, 0.82, dd );
  float seamL = smoothstep( 0.12, 0.62, d1.b );
  float miss = step( h2, 0.05 * sMiss + 0.08 * sMiss * sMiss );
  float charP = step( h1, 0.3 * sChar ) * ( 1.0 - miss );
  float dentP = step( h3, 0.38 * sDent ) * ( 1.0 - miss );
  float bentP = step( h4, 0.24 * sBent ) * ( 1.0 - miss );
  bbMiss = miss;
  // charred plates: blackened scorched paint, blistered, glowing only along the seams right after a hit
  if ( charP > 0.5 ) {
    float cn = bbVN( bbUV * 6.0 + h1 * 40.0 ) * 0.6 + mix( 0.5, bbVN( bbUV * 17.0 + h1 * 9.0 ), bbAA ) * 0.4;
    float darkK = mix( 0.6, 0.34, sChar );
    base = mix( base, base * vec3( 0.46, 0.4, 0.36 ) * darkK * ( 0.7 + 1.0 * cn ), 0.85 );
    base = mix( base, vec3( 0.2, 0.15, 0.11 ) * 0.3 * seamL, seamL * 0.3 * ( 1.0 - cn ) );
    myRough = mix( myRough, 0.9, 0.8 );
    myMetal = mix( myMetal, 0.12, 0.8 );
    bumpH += ( cn - 0.5 ) * 0.9 * bbAA;
    bbCoatK = 0.0;
  }
  // crumpled / dented plates: deep stress wrinkles and a dark pressed-in tone with scuffed bare metal on the ridges
  if ( dentP > 0.5 ) {
    float cw = bbVN( bbUV * 13.0 + h3 * 31.0 ) * 0.55 + bbVN( bbUV * 29.0 + h3 * 7.0 ) * 0.45;
    bumpH += ( cw - 0.5 ) * 3.4 * bbAA + ( cw - 0.5 ) * 0.9;
    base *= 0.66 + 0.7 * cw;
    float ridge = smoothstep( 0.66, 0.86, cw );
    base = mix( base, uPalC[ 2 ] * 0.3, ridge * 0.4 );
    myMetal = mix( myMetal, 0.5, ridge );
    myRough = mix( myRough, 0.64, ridge );
    ao *= 1.0 - 0.4 * ( 1.0 - cw );
  }
  // bent plates: sprung open at one side (flat tilt facet + dark gap shadow + a bright bent lip), hanging off its fixings
  if ( bentP > 0.5 ) {
    float ang = h4 * 6.2831;
    vec2 bdir = vec2( cos( ang ), sin( ang ) );
    bumpH += dot( bbUV, bdir ) * 12.0 * bbAA;
    float gap = smoothstep( 0.0, 0.5, seamL ) ;
    base *= mix( 1.0, 0.5, gap );
    base = mix( base, uPalC[ 2 ] * 0.45, seamL * 0.4 );
    myMetal = mix( myMetal, 0.5, seamL );
    myRough = mix( myRough, 0.6, seamL );
    ao *= 1.0 - 0.45 * seamL;
    bbCoatK = min( bbCoatK, 0.5 );
  }
  // missing plates: dark frame with torn lip; guts glow and sputter (intermittent)
  if ( miss > 0.5 ) {
    vec2 gB = bbUV * 19.0 + uSeed.xy * 7.0 + h2 * 20.0;
    vec2 cellB = floor( gB );
    float hB = bbHash( cellB.x * 17.0 + cellB.y * 131.0 + uSeed.z * 29.0 );
    float trace = max( step( 0.86, fract( gB.x + floor( gB.y ) * 0.37 ) ), step( 0.86, fract( gB.y + floor( gB.x * 0.5 ) * 0.21 ) ) );
    float nodeB = step( 0.78, hB ) * smoothstep( 0.5, 0.15, length( fract( gB ) - 0.5 ) );
    float wireW = bbUV.x * 8.0 + sin( bbUV.y * 10.0 + uSeed.x * 6.0 ) * 0.45;
    float wire = smoothstep( 0.22, 0.0, abs( fract( wireW ) - 0.5 ) - 0.16 ) * step( 0.4, bbHash( floor( wireW ) + uSeed.y * 13.0 ) );
    vec3 wireC = mix( vec3( 0.7, 0.07, 0.04 ), vec3( 0.05, 0.16, 0.6 ), step( 0.5, bbHash( floor( wireW ) * 3.1 ) ) );
    float sput = mix( 1.0, step( 0.35, bbHash( floor( uTime * 9.0 ) + h2 * 91.0 ) ) * 0.85 + 0.15, smoothstep( 0.55, 0.9, dd ) );
    float pulseG = 0.65 + 0.35 * sin( uTime * 4.0 + h2 * 40.0 );
    float lipT = smoothstep( 0.22, 0.62, d1.b );
    vec3 ink = vec3( 0.014, 0.014, 0.018 ) + uPalC[ 2 ] * 0.05 * ( 0.4 + 0.6 * grainV );
    ink += wireC * wire * 0.5 + uPalC[ 4 ] * 0.12 * trace;
    vec3 lipC = mix( uPalC[ 2 ] * 0.5, vec3( 0.06, 0.05, 0.045 ), 0.3 + 0.4 * grainV );
    base = mix( ink, lipC, lipT );
    myMetal = mix( 0.4, 0.55, lipT );
    myRough = mix( 0.62, 0.58, lipT );
    // glow sits in the recess (not on the torn lip): wide dim wash + bright nodes, and a hot flash of live wiring
    float inside = 1.0 - lipT;
    myEmissive = uPalC[ 4 ] * inside * ( 0.12 * ( 0.4 + 0.6 * trace + 0.8 * wire ) + 0.9 * nodeB ) * pulseG * sput;
    myEmissive += wireC * wire * inside * 0.8 * sput;
    myEmissive += vec3( 0.55, 0.85, 1.0 ) * inside * step( 0.97, bbHash( floor( uTime * 8.0 ) * 1.7 + hB * 40.0 + h2 * 9.0 ) ) * step( 0.7, hB ) * 1.6 * smoothstep( 0.5, 0.8, dd );
    bumpH = mix( bumpH, -1.4 + lipT * 2.2, 0.95 );
    ao *= mix( 0.3, 0.95, lipT );
    bbCoatK = 0.0;
    bbHole = 1.0;
  }
}
// ---- paint retention: however battered, a panel keeps a share of its livery colour (hue-true, per channel) and bare metal stays
// dull - a 95% bot must still read as its maker by colour, and never as a uniform dark mirror. Holes (missing plates / breaches) are exempt.
if ( bbI <= 3 ) {
  float dmgK = smoothstep( 0.05, 0.5, uDamage );
  if ( bbI <= 1 ) base = max( base, paintRef * ( 0.46 - 0.4 * bbHole ) * dmgK );
  myMetal = mix( myMetal, min( myMetal, 0.5 ), dmgK );
  myRough = mix( myRough, max( myRough, 0.5 ), dmgK * 0.8 );
}
bbCoat = isPaint * bbCoatK * ( 1.0 - bbMiss ) * ( 1.0 - wearMask ) * ( 1.0 - 0.75 * grime ) * ( 1.0 - 0.9 * clamp( dmg * 1.4, 0.0, 1.0 ) * 0.7 ) * ( 1.0 - 0.9 * decA ) * ( 1.0 - rustAmt * 0.6 );
// metallic flake in the paint: tiny view-dependent glints
bbFlake = isPaint * bbAAT * ( 1.0 - dmg ) * step( 0.5, myMetal ) * step( 0.992, bbHash( floor( bbUV.x * 190.0 ) * 7.0 + floor( bbUV.y * 190.0 ) * 131.0 + uSeed.x * 17.0 ) );
diffuseColor.rgb = base;
`;

const FRAG_ROUGH = /* glsl */ `
float roughnessFactor = myRough;
`;
const FRAG_METAL = /* glsl */ `
float metalnessFactor = myMetal;
`;

const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
#ifndef BOT_SKINNED
  if ( uHitCount > 0.5 ) {
    vec3 tilt = vec3( 0.0 );
    for ( int i = 0; i < HIT_N; i ++ ) {
      if ( i >= int( uHitCount ) ) break;
      vec3 dv = bbP - uHitP[ i ].xyz;
      float rr = uHitP[ i ].w;
      float q = exp( - dot( dv, dv ) / ( rr * rr ) );
      tilt -= dv * ( 2.0 * uHitS[ i ].x * q / ( rr * rr ) );
    }
    tilt *= 4.4;
    tilt -= bbN * dot( tilt, bbN );
    vec3 nO = normalize( bbN + tilt );
    vec3 nV = normalize( mat3( vN0, vN1, vN2 ) * nO );
    normal = nV;
  }
#endif
#ifndef BOT_LITE
  normal = bbBump( - vViewPosition, normal, bumpH, 0.5 );
#endif
}
`;

const FRAG_EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 vdir = normalize( vViewPosition );
  float ndv = clamp( dot( normal, vdir ), 0.0, 1.0 );
  float fres = pow( 1.0 - ndv, 2.6 );
  // keep the hue: scale the whole colour down when its brightest channel is over the cap (no pure-white bloom blow-out)
  float emMax = max( max( myEmissive.r, myEmissive.g ), myEmissive.b );
  totalEmissiveRadiance += myEmissive * min( 1.0, 1.5 / max( emMax, 1e-3 ) );
  totalEmissiveRadiance += uRim * fres * ( 0.35 + 0.65 * ao ) * uLiv.w;
  // livery-tinted silhouette light: a tight fresnel band in the maker's glow colour so the outline pops against the dark arena
  totalEmissiveRadiance += uPalC[ 4 ] * 0.05 * pow( 1.0 - ndv, 4.0 ) * ( 0.4 + 0.6 * ao ) * uLiv.w * step( 0.5, uLiv.w );
  // hit flash: a ~70 ms rim / fresnel glow on the struck part (the body itself stays unlit)
  totalEmissiveRadiance += vec3( 1.0, 0.7, 0.42 ) * uFlash * uFlash * ( 0.03 + 1.5 * pow( 1.0 - ndv, 3.0 ) );
}
`;

const FRAG_AO = /* glsl */ `
#include <lights_fragment_end>
{
  // hemisphere occlusion: surfaces facing down / sideways sit in the shade of the body above them, tops catch the sky (form definition)
  vec3 hwn = inverseTransformDirection( normal, viewMatrix );
  float hemi = smoothstep( -0.6, 0.8, hwn.y );
  ao *= mix( 0.5, 1.0, hemi );
}
reflectedLight.indirectDiffuse *= ao;
reflectedLight.indirectSpecular *= mix( 1.0, ao, 0.7 );
// hot light strips in the environment must not turn paint / steel into a white-orange mirror (hue-keeping soft cap)
{
  float isM = max( max( reflectedLight.indirectSpecular.r, reflectedLight.indirectSpecular.g ), reflectedLight.indirectSpecular.b );
  if ( isM > 0.7 ) reflectedLight.indirectSpecular *= ( 0.7 + ( isM - 0.7 ) * 0.3 ) / isM;
  float dsM = max( max( reflectedLight.directSpecular.r, reflectedLight.directSpecular.g ), reflectedLight.directSpecular.b );
  if ( dsM > 0.6 ) reflectedLight.directSpecular *= ( 0.6 + ( dsM - 0.6 ) * 0.3 ) / dsM;
}
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && !defined( BOT_SKINNED_NOCOAT )
if ( bbCoat > 0.02 ) {
  // clear-coat: a second, sharp environment reflection on top of the paint (smooth normal, no dents / bump)
  vec3 ccN = normalize( nonPerturbedNormal );
  float ccNV = clamp( dot( ccN, geometryViewDir ), 0.0, 1.0 );
  float ccF = 0.05 + 0.95 * pow( 1.0 - ccNV, 5.0 );
  vec3 ccR = min( getIBLRadiance( geometryViewDir, ccN, 0.09 ), vec3( 0.55 ) );
  reflectedLight.indirectSpecular += ccR * ccF * bbCoat * ( 0.9 + bbFlake * 6.0 ) * mix( 0.6, 1.0, ao );
}
#endif
`;

// hue-preserving highlight knee: a specular / clear-coat hotspot on saturated paint (Talon's red pauldron next to a hot rim light) used to
// run far past 1.0 and bloom + tonemap straight to white-orange; above the knee the whole colour is scaled down so the hue survives
const FRAG_KNEE = /* glsl */ `
{
  float kMax = max( max( outgoingLight.r, outgoingLight.g ), outgoingLight.b );
  if ( kMax > 1.0 ) outgoingLight *= ( 1.0 + ( kMax - 1.0 ) * 0.28 ) / kMax;
}
#include <opaque_fragment>
`;

const CACHE_KEY = 'bot-material-v7';

// ------------------------------------------------------------------------------------------------
// Material handle
// ------------------------------------------------------------------------------------------------

export interface BotMaterialOptions {
  livery: Livery;
  /** per-part random seed (texture offset + flicker phase) */
  seed?: number;
  /** true for SkinnedMesh (fists): disables part-space dents */
  skinned?: boolean;
}

let seedCounter = 1;

export class BotMaterialHandle {
  readonly material: MeshStandardMaterial;
  readonly livery: Livery;
  damage = 0;
  private heatAge = 99;
  /** true while the hit flash or heat glow is still animating; Bot.update skips idle materials */
  busy = false;
  flash = 0;
  private uDamage = new Uniform(0);
  private uFlash = new Uniform(0);
  private uSeed = new Uniform(new Vector3());
  private uHitP = new Uniform<Vector4[]>(Array.from({ length: HIT_MAX }, () => new Vector4(0, 0, 0, 0.1)));
  private uHitS = new Uniform<Vector4[]>(Array.from({ length: HIT_MAX }, () => new Vector4()));
  private uHitCount = new Uniform(0);
  private pal: PaletteUniforms;
  private hitHead = 0;
  private hitN = 0;

  constructor(opts: BotMaterialOptions) {
    this.livery = opts.livery;
    this.pal = paletteFor(opts.livery);
    const s = opts.seed ?? seedCounter++;
    const r = (k: number): number => {
      const x = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    this.uSeed.value.set(r(1) * 4, r(2) * 4, r(3) * 4);
    const skinned = !!opts.skinned;
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    m.name = 'BotMaterial';
    m.defines = {};
    if (skinned) m.defines.BOT_SKINNED = '';
    if (liteMode) m.defines.BOT_LITE = '';
    m.customProgramCacheKey = (): string => CACHE_KEY + (skinned ? '-skin' : '') + (m.defines && 'BOT_LITE' in m.defines ? '-lite' : '');
    liveHandles.add(this);
    m.onBeforeCompile = (shader): void => this.patch(shader);
    this.material = m;
  }

  /** re-evaluate the quality define (called when the tier changes at runtime) */
  applyLite(): void {
    const m = this.material;
    m.defines = m.defines ?? {};
    if (liteMode) m.defines.BOT_LITE = '';
    else delete m.defines.BOT_LITE;
    m.needsUpdate = true;
  }

  private patch(shader: WebGLProgramParametersWithUniforms): void {
    const u = shader.uniforms;
    u.uPalC = this.pal.uPalC;
    u.uPalM = this.pal.uPalM;
    u.uLiv = this.pal.uLiv;
    u.uBlk = this.pal.uBlk;
    u.uSeed = this.uSeed;
    u.uDamage = this.uDamage;
    u.uFlash = this.uFlash;
    u.uHitP = this.uHitP;
    u.uHitS = this.uHitS;
    u.uHitCount = this.uHitCount;
    u.uTime = botGlobals.uTime;
    u.uRim = botGlobals.uRim;
    u.uDetail = botGlobals.uDetail;
    u.uDetail2 = botGlobals.uDetail2;
    u.uDecal = botGlobals.uDecal;
    const defs = `#define HIT_N ${HIT_MAX}\n#define DEC_COLS ${DECAL_COLS}\n#define DEC_ROWS ${DECAL_ROWS}\n`;
    shader.vertexShader = defs + shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    shader.fragmentShader = defs + shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', FRAG_METAL)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', FRAG_EMISSIVE)
      .replace('#include <lights_fragment_end>', FRAG_AO)
      .replace('#include <opaque_fragment>', FRAG_KNEE);
  }

  /** Part damage 0..1 (scratches, soot, cracks, hot glow, flicker). */
  setDamage(v: number): void {
    this.damage = Math.min(1, Math.max(0, v));
    this.uDamage.value = this.damage;
  }

  /**
   * Register an impact at a point in part (mesh-local) space. strength 0..1 scales dent depth,
   * scorch and the short-lived heat glow. Recent hits live in a ring buffer of HIT_MAX.
   */
  addHit(p: { x: number; y: number; z: number }, strength = 0.7, radius = 0.1): void {
    const i = this.hitHead;
    this.hitHead = (this.hitHead + 1) % HIT_MAX;
    this.hitN = Math.min(HIT_MAX, this.hitN + 1);
    this.uHitP.value[i].set(p.x, p.y, p.z, radius);
    const sev = 0.5 + 0.5 * Math.pow(this.damage, 0.62);
    this.uHitS.value[i].set(strength * 0.032, Math.min(1, strength * sev * 0.9), Math.min(1, strength), i);
    this.uHitCount.value = this.hitN;
    this.flash = 1;
    this.uFlash.value = 1;
    this.heatAge = 0;
    this.busy = true;
  }

  clearHits(): void {
    this.hitN = 0;
    this.hitHead = 0;
    this.uHitCount.value = 0;
    for (const v of this.uHitS.value) v.set(0, 0, 0, 0);
  }

  /** Per-frame decay: flash (~70 ms) and heat glow (~1.5 s). Scorch and dents persist. */
  update(dt: number): void {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt / 0.07);
      this.uFlash.value = this.flash;
    }
    if (this.flash <= 0 && (this.hitN === 0 || this.heatAge >= 4.5)) this.busy = false;
    // heat glow of recent hits fades fast (tau 0.8 s = ~1.5 s afterglow); after 4.5 s it is invisible, so stop touching the uniforms
    if (this.hitN > 0 && this.heatAge < 4.5) {
      this.heatAge += dt;
      const k = Math.exp(-dt / 0.8);
      for (let i = 0; i < this.hitN; i++) this.uHitS.value[i].z *= k;
    }
  }

  dispose(): void {
    liveHandles.delete(this);
    this.material.dispose();
  }
}
