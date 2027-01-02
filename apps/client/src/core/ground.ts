import { content } from '@bml/content';
import { CHUNK_TILES, type GroundDef, type Pos, heightAt } from '@bml/shared';
import { BufferImageSource, GlProgram, Mesh, MeshGeometry, RenderTexture, type Renderer, Shader } from 'pixi.js';
import { roadOver, smoothRoads } from './road.ts';
import type { Sprites } from './sprites.ts';

/** Pixels of a drawing per tile: the grid of every sprite. */
export const ART = 32;
/** Close enough for a slope to show on one screen: this is a map one walks on. */
const CONTOUR_METRES = 0.5;
/** Tiles known around the chunk, so that shores and roads go on without a seam. */
const MARGIN = 2;
const SIDE = CHUNK_TILES + 2 * MARGIN;
/** The relief is smooth over this many tiles. */
const CELL = 2;
/** One before, two after: the shader looks a little to each side. */
const KNOTS = CHUNK_TILES / CELL + 3;
/** Its tone compares a place with the ground this far around it. */
const AROUND = 48;

/** What the shader draws differently. The rest of the look is the colour of the definition. */
const LOOK = { land: 0, water: 1, ford: 2, road: 3, floor: 4, rock: 5, unknown: 6, tiles: 7 } as const;
/** Added to the look of a land tile that has nothing else within two tiles: no outline to compute, which is half of the work. */
const PLAIN = 8;
/** Added when there is a road within two tiles. */
const BY_ROAD = 16;
function lookOf(def: GroundDef | undefined): number {
  if (!def || def.id === 0) return LOOK.unknown;
  if (def.water) return def.solid ? LOOK.water : LOOK.ford;
  if (def.cover) return def.step === 'wood' ? LOOK.floor : LOOK.tiles;
  if (def.solid && def.opaque) return LOOK.rock;
  return def.step === 'road' || (def.speed ?? 1) > 1 ? LOOK.road : LOOK.land;
}

export const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
uniform mat3 uProjectionMatrix, uWorldTransformMatrix, uTransformMatrix;
out vec2 vAt;
void main() {
  vAt = aPosition;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.)).xy, 0., 1.);
}`;
/** Ordered dither, 0..1, on a 4 x 4 grid. */
export const BAYER = /* glsl */ `
const float B4[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
float bayer(ivec2 p) { return (B4[(p.y & 3) * 4 + (p.x & 3)] + .5) / 16.; }`;

const FRAGMENT = /* glsl */ `#version 300 es
in vec2 vAt;
out vec4 color;
/* Without the word, a phone reads the relief on 16 bits, and the contours become stairs. */
uniform highp sampler2D uTiles, uRelief, uRoads;
uniform vec2 uOrigin;
uniform float uSurface;
${BAYER}
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float wave(vec2 p) { vec2 b = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(b), hash(b + vec2(1., 0.)), f.x), mix(hash(b + vec2(0., 1.)), hash(b + 1.), f.x), f.y); }
vec4 tile(ivec2 t) { return texelFetch(uTiles, t + ${MARGIN}, 0); }
int look(vec4 t) { return int(t.a * 255. + .5) & 7; }
/* x: height in contour steps, y: tone. */
vec2 relief(vec2 p) {
  vec2 q = p / ${CELL}. + 1.;
  ivec2 b = ivec2(floor(q));
  vec2 f = fract(q);
  return mix(mix(texelFetch(uRelief, b, 0).xy, texelFetch(uRelief, b + ivec2(1, 0), 0).xy, f.x), mix(texelFetch(uRelief, b + ivec2(0, 1), 0).xy, texelFetch(uRelief, b + 1, 0).xy, f.x), f.y);
}
/* A block of two by two around this tile, towards that corner. */
bool stone(ivec2 t, int x, int y) { return look(tile(t + ivec2(x, 0))) == ${LOOK.rock} && look(tile(t + ivec2(0, y))) == ${LOOK.rock} && look(tile(t + ivec2(x, y))) == ${LOOK.rock}; }
vec4 spline(float t) { float s = 1. - t; return vec4(s * s * s, 3. * t * t * t - 6. * t * t + 4., 3. * s * s * s - 6. * s * s + 4., t * t * t) / 6.; }

void main() {
  vec2 art = floor(vAt * ${ART}.);
  ivec2 px = ivec2(art);
  vec2 p = (art + .5) / ${ART}.;
  vec2 world = uOrigin + p;
  float dither = bayer(px);

  vec4 own = tile(ivec2(floor(p)));
  int k = look(own);
  float water = 0., road = -1., rock = 0., land = 0.;
  vec3 waterColor = vec3(0.), roadColor = vec3(0.), landColor = vec3(0.), rockColor = vec3(0.);
  int near = int(own.a * 255. + .5);
  bool pillar = false;
  bool plain = (near & ${PLAIN}) != 0;
  ivec2 b;
  vec2 f;
  if (!plain) {
    /* Share of water, road and rock around this point: a smooth outline from square tiles. */
    vec2 q = p - .5 + (vec2(wave(world * .9), wave(world * .9 + 37.)) - .5) * .7;
    b = ivec2(floor(q));
    f = fract(q);
    vec4 wx = spline(f.x), wy = spline(f.y);
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
      vec4 t = tile(b + ivec2(i - 1, j - 1));
      float w = wx[i] * wy[j];
      int k = look(t);
      if (k == ${LOOK.water} || k == ${LOOK.ford}) { water += w; waterColor += t.rgb * w; }
      else if (k == ${LOOK.rock}) { rock += w; rockColor += t.rgb * w; }
      else if (k == ${LOOK.land}) { land += w; landColor += t.rgb * w; }
    }
    /* Dug by hand, tile by tile: a hole of one tile must show, and a gallery be as wide as the one who walks in it. */
    if (uSurface < .5) {
      rock = 1. - (1. - rock) * 1.3;
      /* A pillar or a wall of one tile stops whoever walks into it: it shows, whatever is around. */
      ivec2 t = ivec2(floor(p));
      if (k == ${LOOK.rock} && !(stone(t, -1, -1) || stone(t, 1, -1) || stone(t, -1, 1) || stone(t, 1, 1))) {
        vec2 d = fract(p) - .5 + (q - p + .5) * .3;
        ivec2 to = ivec2(sign(d));
        if (look(tile(t + ivec2(to.x, 0))) == ${LOOK.rock}) d.x = 0.;
        if (look(tile(t + ivec2(0, to.y))) == ${LOOK.rock}) d.y = 0.;
        rock = max(rock, .95 - length(d));
        rockColor = own.rgb * rock;
        pillar = true;
      }
    }
    if ((near & ${BY_ROAD}) != 0) {
      road = 0.;
      /* Nature wanders, a road was drawn with a ruler: its own outline, from the point itself: see road.ts. */
      vec2 at = p - .5;
      ivec2 c = ivec2(floor(at));
      float paved = 0.;
      vec4 wx = spline(fract(at.x)), wy = spline(fract(at.y));
      for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
        ivec2 to = c + ivec2(i - 1, j - 1);
        float w = wx[i] * wy[j];
        /* How far inside of the road: 0 on its edge. */
        vec2 share = texelFetch(uRoads, to + ${MARGIN}, 0).xy;
        road += (share.x - share.y) * w;
        vec4 t = tile(to);
        if (look(t) == ${LOOK.road}) { paved += w; roadColor += t.rgb * w; }
      }
      /* A path dissolves in the street, as the other grounds do. */
      vec4 pick = tile(c + ivec2(step(vec2(dither, bayer(px.yx + 2)) * .7 + .15, fract(at))));
      if (look(pick) == ${LOOK.road}) roadColor = pick.rgb;
      else if (paved > 0.) roadColor /= paved;
      else road = -1.;
    }
  }
  vec3 c;

  if (k == ${LOOK.unknown}) c = own.rgb;
  else if (k == ${LOOK.floor}) {
    /* Boards, eight pixels wide, with staggered ends. */
    float board = floor(art.y / 8.);
    float end = mod(art.x + hash(vec2(board, uOrigin.y)) * 96., 48.);
    c = own.rgb * (.92 + .16 * hash(vec2(board, floor((art.x + hash(vec2(board, uOrigin.y)) * 96.) / 48.))));
    if (mod(art.y, 8.) < 1. || end < 1.) c *= .72;
  } else if (k == ${LOOK.tiles}) {
    vec2 slab = floor(art / 16.);
    c = own.rgb * (.92 + .16 * hash(slab + uOrigin));
    if (mod(art.x, 16.) < 1. || mod(art.y, 16.) < 1.) c *= .78;
  } else if (rock > .5) {
    /* As on a cave survey: a lit rim, then hatching that fades in the mass. */
    vec3 mass = rockColor / rock;
    c = mass * (.94 + .1 * step(.985, hash(floor(art / vec2(3., 2.)) + uOrigin)));
    bool ruled = mod(art.x + art.y, 6.) < 1.;
    if (pillar) {
      /* It stands on the floor: a lit top, and the face one leans on. Otherwise it reads as a pit. */
      bool face = fract(p.y) > .6;
      c = mass * (face ? (mod(art.x, 5.) < 1. ? .7 : .95) : 1.6 + .2 * step(.9, hash(floor(art / vec2(3., 2.)) + uOrigin)));
      if (rock < .6) c = face ? mass * .5 : vec3(.5, .68, .66);
    } else if (rock < .6) c = vec3(.5, .68, .66);
    else if (rock < .95 && ruled && dither > (rock - .6) * 1.8) c = mix(mass, vec3(.5, .68, .66), .5);
  } else {
    c = own.rgb;
    if (!plain) {
      /* Each ground dissolves in the next. */
      vec2 cut = vec2(dither, bayer(px.yx + 2)) * .7 + .15;
      vec4 pick = tile(b + ivec2(step(cut, f)));
      c = look(pick) == ${LOOK.land} ? pick.rgb : land > 0. ? landColor / land : rock > 0. ? rockColor / rock : own.rgb;
    }
    vec2 here = relief(p);
    if (uSurface > .5) {
      /* Hypsometric tones: cold in the hollows, pale on the heights, lit from the north-west. */
      vec2 up = relief(p - .6);
      float tone = clamp(here.y + .5, 0., .999) * 6. + clamp((here.x - up.x) * 1.6, -.8, .8);
      float band = clamp(floor(tone + (dither - .5) * .42), 0., 5.) / 5.;
      c *= mix(vec3(.66, .76, .86), vec3(1.3, 1.27, 1.16), band);
      /* A tuft here and there. */
      vec2 cell = floor(art / vec2(13., 9.)), in_ = mod(art, vec2(13., 9.)) - 4.;
      if (hash(cell + uOrigin) > .9 && in_.y >= 0. && in_.y < 3. && (abs(in_.x) == 2. - in_.y || (in_.x == 0. && in_.y < 2.))) c *= 1.28;
      float h = here.x, line = 0.;
      float e = floor(relief(p + vec2(1. / ${ART}., 0.)).x), s = floor(relief(p + vec2(0., 1. / ${ART}.)).x);
      if (floor(h) != e || floor(h) != s) line = max(max(floor(h), e), s);
      if (line > 0.) c = mix(c, mod(line, 5.) < 1. ? vec3(.62, .84, .76) : vec3(.42, .7, .65), mod(line, 5.) < 1. ? .95 : .78);
    } else {
      float grain = hash(floor(art / vec2(3., 2.)) + uOrigin);
      c *= grain > .97 ? 1.25 : grain < .03 ? .8 : 1.;
    }
    if (road > 0.) {
      c = roadColor;
      float worn = hash(floor(art / vec2(5., 3.)) + uOrigin);
      c *= worn > .98 ? .88 : worn < .02 ? 1.07 : 1.;
      if (road < .024) c *= .74;
    }
  }
  if (water > .42 && k != ${LOOK.floor} && k != ${LOOK.tiles}) {
    bool ford = k == ${LOOK.ford};
    c = waterColor / water;
    float deep = (water - .42) / .58 + (dither - .5) * .16;
    c *= deep < .3 ? 1.28 : deep < .72 ? 1.08 : .88;
    float glint = hash(floor(art / vec2(ford ? 6. : 9., 2.)) + uOrigin);
    if (glint > (ford ? .975 : .988)) c += vec3(.08, .17, .2);
  } else if (water > .33 && k != ${LOOK.floor} && k != ${LOOK.tiles}) c = mix(c, vec3(.33, .6, .58), .8);
  color = vec4(c, 1.);
}`;

export const quad = (w: number, h: number): MeshGeometry => new MeshGeometry({ positions: new Float32Array([0, 0, w, 0, w, h, 0, h]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });

const copy = (): GlProgram =>
  GlProgram.from({
    vertex: VERTEX,
    fragment: `#version 300 es
in vec2 vAt;
out vec4 color;
uniform sampler2D uPicture;
void main() { color = texelFetch(uPicture, min(ivec2(vAt), textureSize(uPicture, 0) - 1), 0); }`,
    name: 'picture',
    preferredFragmentPrecision: 'highp',
  });
/** Shows a picture that fills the screen. A sprite would do, three times slower without a graphics card: its shader chooses among sixteen textures for each dot. */
export const picture = (texture: RenderTexture, geometry: MeshGeometry): Mesh => new Mesh({ geometry, shader: new Shader({ glProgram: copy(), resources: { uPicture: texture.source } }) as never });

/** The ground of one chunk, drawn once by the graphics card. `groundAt` may answer undefined outside of the chunk. */
export class GroundPainter {
  #tiles = new Uint8Array(SIDE * SIDE * 4);
  #relief = new Float32Array(KNOTS * KNOTS * 2);
  #tileSource = new BufferImageSource({ resource: this.#tiles, width: SIDE, height: SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
  #roads = new Float32Array(SIDE * SIDE * 2);
  #roadSource = new BufferImageSource({ resource: this.#roads, width: SIDE, height: SIDE, format: 'rg32float', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
  #reliefSource = new BufferImageSource({ resource: this.#relief, width: KNOTS, height: KNOTS, format: 'rg32float', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
  #shader = new Shader({
    glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'ground', preferredFragmentPrecision: 'highp' }),
    resources: { uTiles: this.#tileSource, uRelief: this.#reliefSource, uRoads: this.#roadSource, place: { uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' }, uSurface: { value: 1, type: 'f32' } } },
  });
  #mesh = new Mesh({ geometry: quad(CHUNK_TILES, CHUNK_TILES), shader: this.#shader as never });
  /** As the sprites see them: another season, other colours. */
  #looks = new Map<number, [r: number, g: number, b: number, look: number]>();
  #version = 0;
  #sprites: Sprites;
  constructor(sprites: Sprites) {
    this.#sprites = sprites;
  }

  #lookAt(id: number): [r: number, g: number, b: number, look: number] {
    let look = this.#looks.get(id);
    if (!look) {
      const def = content.grounds.byId(id);
      const color = def ? this.#sprites.ground(def.key, def.color) : 0x08212a;
      this.#looks.set(id, (look = [color >> 16, (color >> 8) & 255, color & 255, lookOf(def)]));
    }
    return look;
  }
  #hasRoad(): boolean {
    for (let i = 3; i < this.#tiles.length; i += 4) if (this.#tiles[i] === LOOK.road) return true;
    return false;
  }
  /** Whether a road runs over part of a tile of the chunk painted last. */
  underRoad(x: number, y: number): boolean {
    const [i, j] = [x + MARGIN, y + MARGIN];
    return (this.#tiles[(j * SIDE + i) * 4 + 3]! & BY_ROAD) !== 0 && roadOver(this.#roads, SIDE, i, j);
  }
  paint(renderer: Renderer, origin: Pos, groundAt: (x: number, y: number) => number | undefined, into?: RenderTexture): RenderTexture {
    if (this.#version !== this.#sprites.version) this.#looks.clear();
    this.#version = this.#sprites.version;
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        const clamp = (v: number): number => Math.min(Math.max(v - MARGIN, 0), CHUNK_TILES - 1);
        // Beyond what is known, the edge goes on.
        const id = groundAt(x - MARGIN, y - MARGIN) ?? groundAt(clamp(x), clamp(y)) ?? 0;
        this.#tiles.set(this.#lookAt(id), (y * SIDE + x) * 4);
      }
    }
    if (this.#hasRoad()) {
      const clamp = (v: number): number => Math.min(Math.max(v, 0), CHUNK_TILES - 1);
      this.#roads.set(smoothRoads(-MARGIN, SIDE, (x, y) => this.#lookAt(groundAt(x, y) ?? groundAt(clamp(x), clamp(y)) ?? 0)[3] === LOOK.road));
      this.#roadSource.update();
    }
    const at = (x: number, y: number): number => (y * SIDE + x) * 4;
    const looks = Uint8Array.from({ length: SIDE * SIDE }, (_, i) => this.#tiles[i * 4 + 3]!);
    const around = (x: number, y: number, test: (i: number) => boolean): boolean => {
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (test((y + j) * SIDE + x + i)) return true;
      return false;
    };
    for (let y = MARGIN; y < SIDE - MARGIN; y++) {
      for (let x = MARGIN; x < SIDE - MARGIN; x++) {
        const own = this.#tiles.subarray(at(x, y), at(x, y) + 4);
        if (around(x, y, (i) => looks[i] === LOOK.road)) own[3]! |= BY_ROAD;
        else if (own[3] === LOOK.land && !around(x, y, (i) => looks[i] !== LOOK.land || own[0] !== this.#tiles[i * 4] || own[1] !== this.#tiles[i * 4 + 1] || own[2] !== this.#tiles[i * 4 + 2])) own[3]! |= PLAIN;
      }
    }
    if (origin.level === 0) {
      const around = (x: number, y: number): number => (heightAt(x - AROUND, y) + heightAt(x + AROUND, y) + heightAt(x, y - AROUND) + heightAt(x, y + AROUND)) / 4;
      const [a, b, c, d] = [[0, 0], [CHUNK_TILES, 0], [0, CHUNK_TILES], [CHUNK_TILES, CHUNK_TILES]].map(([x, y]) => around(origin.x + x!, origin.y + y!)) as [number, number, number, number];
      for (let y = 0; y < KNOTS; y++) {
        for (let x = 0; x < KNOTS; x++) {
          const [tx, ty] = [(x - 1) * CELL, (y - 1) * CELL];
          const h = heightAt(origin.x + tx, origin.y + ty);
          const [u, v] = [tx / CHUNK_TILES, ty / CHUNK_TILES];
          const mean = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
          this.#relief.set([h / CONTOUR_METRES, (h - mean) / 5], (y * KNOTS + x) * 2);
        }
      }
      this.#reliefSource.update();
    }
    this.#tileSource.update();
    const place = this.#shader.resources.place.uniforms as { uOrigin: Float32Array; uSurface: number };
    // Enough to tell neighbours apart, small enough for a float.
    place.uOrigin.set([origin.x % 1024, origin.y % 1024]);
    place.uSurface = origin.level === 0 ? 1 : 0;
    const target = into ?? RenderTexture.create({ width: CHUNK_TILES * ART, height: CHUNK_TILES * ART, scaleMode: 'nearest', resolution: 1, antialias: false });
    this.#mesh.scale.set(ART);
    renderer.render({ container: this.#mesh, target, clear: true });
    return target;
  }
}
