import { daylight, dayFraction } from '@bml/shared';
import { BufferImageSource, Container, GlProgram, Mesh, RenderTexture, type Renderer, Shader } from 'pixi.js';
import { ART, BAYER, VERTEX, picture, quad } from './ground.ts';
import { RAYS, type Walls, cast } from './shade.ts';

/** In pixels of the drawing, from the top left of the light map. */
export type Light = { x: number; y: number; radius: number; /** 0..1 */ strength: number; /** The same place, in tiles of `Walls` */ at: { x: number; y: number } };
/** The nearest ones win. */
const MAX_LIGHTS = 48;
type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** What is left of the colours without a lamp. */
const NIGHT: Rgb = [0.42, 0.6, 0.69];
const BELOW: Rgb = [0.3, 0.4, 0.44];
/** Deep down, nothing comes from the surface any more. */
const DEEP: Rgb = [0.11, 0.16, 0.19];
const DEEP_LEVELS = 4;
const DUSK: Rgb = [0.94, 0.72, 0.66];
const DAWN: Rgb = [0.84, 0.8, 0.76];
/** The sun does not only remove the dark: it bleaches the sheet. */
const SUN: Rgb = [0.055, 0.06, 0.03];

/** Colour of the world: what multiplies it, and what is added to it. */
export function sky(now: number, x: number, level: number, weather: string | undefined): { dark: number; multiply: Rgb; add: Rgb } {
  if (level < 0) return { dark: 1, multiply: mix(BELOW, DEEP, Math.min((-level - 1) / DEEP_LEVELS, 1)), add: [0, 0, 0] };
  const day = daylight(now, x);
  // Full colours at dawn and dusk come half way between night and day.
  const edge = 1 - Math.abs(day * 2 - 1);
  const grey = { rain: 0.86, storm: 0.68, snow: 0.95, cloudy: 0.92, fog: 0.94 }[weather ?? ''] ?? 1;
  const base = mix(mix(NIGHT, [1, 1, 1], day), dayFraction(now, x) < 0.5 ? DAWN : DUSK, edge * 0.75);
  return { dark: 1 - day, multiply: [base[0] * grey, base[1] * (grey + 0.02), base[2] * (grey + 0.05)], add: mix([0, 0, 0], SUN, day * (grey === 1 ? 1 : 0.25)) };
}

const FRAGMENT = /* glsl */ `#version 300 es
in vec2 vAt;
out vec4 color;
uniform highp sampler2D uReach;
uniform vec4 uLights[${MAX_LIGHTS}];
uniform int uCount;
uniform vec2 uOffset;
uniform vec3 uDark, uLit;
uniform vec4 uFog;
${BAYER}
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float cloud(vec2 p) { vec2 b = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(b), hash(b + vec2(1., 0.)), f.x), mix(hash(b + vec2(0., 1.)), hash(b + 1.), f.x), f.y); }
void main() {
  vec2 p = floor(vAt);
  /* The dither belongs to the ground, not to the screen: it does not swim when one walks. */
  float dither = bayer(ivec2(p + uOffset));
  float w = 0.;
  for (int i = 0; i < uCount; i++) {
    vec2 v = p + .5 - uLights[i].xy;
    float radius = abs(uLights[i].z), d = length(v * vec2(1., 1.25)) / radius;
    if (d >= 1.) continue;
    /* Negative: there are walls around this one. */
    if (uLights[i].z < 0. && length(v) > texelFetch(uReach, ivec2(int(fract(atan(v.y, v.x) / 6.2831853 + 1.) * ${RAYS}.) & ${RAYS - 1}, i), 0).x) continue;
    w = max(w, floor((1. - d) * (1. - d * .35) * 5. + dither) / 5. * uLights[i].w);
  }
  vec3 c = mix(uDark, uLit, w);
  if (uFog.a > 0.) {
    vec2 at = (p + uOffset) / 32.;
    float thick = cloud(at / 7. + uFog.x) * .6 + cloud(at / 3. - uFog.x * 1.7) * .4;
    c = mix(c, vec3(uFog.y), uFog.a * floor(clamp(thick * 1.5 - .2, 0., 1.) * 5. + dither) / 5.);
  }
  color = vec4(c, 1.);
}`;

/** One pass: computed at the grain of the drawings, then enlarged like them. */
class Pass {
  readonly view: Mesh;
  #target = RenderTexture.create({ width: 1, height: 1, scaleMode: 'nearest', antialias: false });
  #geometry = quad(1, 1);
  #shader = new Shader({
    glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: 'light', preferredFragmentPrecision: 'highp' }),
    resources: {
      uReach: new BufferImageSource({ resource: new Float32Array(1), width: 1, height: 1, format: 'r32float' }),
      light: {
        uLights: { value: new Float32Array(MAX_LIGHTS * 4), type: 'vec4<f32>', size: MAX_LIGHTS },
        uCount: { value: 0, type: 'i32' },
        uOffset: { value: new Float32Array(2), type: 'vec2<f32>' },
        uDark: { value: new Float32Array(3), type: 'vec3<f32>' },
        uLit: { value: new Float32Array(3), type: 'vec3<f32>' },
        uFog: { value: new Float32Array(4), type: 'vec4<f32>' },
      },
    },
  });
  #mesh = new Mesh({ geometry: this.#geometry, shader: this.#shader as never });

  constructor(blendMode: 'multiply' | 'add', reach: BufferImageSource) {
    this.#shader.resources.uReach = reach;
    this.view = picture(this.#target, this.#geometry);
    this.view.blendMode = blendMode;
  }
  draw(renderer: Renderer, width: number, height: number, set: { lights: (Light & { shaded: boolean })[]; offset: readonly [number, number]; dark: Rgb; lit: Rgb; fog: readonly [drift: number, tone: number, 0, amount: number] }): void {
    if (this.#target.width !== width || this.#target.height !== height) {
      this.#target.resize(width, height);
      this.#geometry.positions = new Float32Array([0, 0, width, 0, width, height, 0, height]);
    }
    const u = this.#shader.resources.light.uniforms as { uLights: Float32Array; uCount: number; uOffset: Float32Array; uDark: Float32Array; uLit: Float32Array; uFog: Float32Array };
    set.lights.forEach((l, i) => u.uLights.set([l.x, l.y, l.shaded ? -l.radius : l.radius, l.strength], i * 4));
    u.uCount = set.lights.length;
    u.uOffset.set(set.offset);
    u.uDark.set(set.dark);
    u.uLit.set(set.lit);
    u.uFog.set(set.fog);
    renderer.render({ container: this.#mesh, target: this.#target, clear: true });
  }
}

/** The sky multiplies the world in cold, lamps give it back its colours and add a little warmth. */
export class LightMap {
  /** One row per light: how far it goes in each direction, in pixels of the drawing. */
  #reach = new Float32Array(RAYS * MAX_LIGHTS);
  #reachSource = new BufferImageSource({ resource: this.#reach, width: RAYS, height: MAX_LIGHTS, format: 'r32float', alphaMode: 'no-premultiply-alpha', scaleMode: 'nearest' });
  #multiply = new Pass('multiply', this.#reachSource);
  #add = new Pass('add', this.#reachSource);
  readonly view = new Container({ children: [this.#multiply.view, this.#add.view] });

  /** `origin`: place of the top left of the map, in pixels of the drawing. */
  draw(renderer: Renderer, [width, height]: readonly [number, number], origin: readonly [number, number], lights: Light[], walls: Walls | undefined, { dark, multiply, add }: ReturnType<typeof sky>, fog: { amount: number; drift: number }, flash: number, /** The second pass: warmth, sun, lightning */ glowing: boolean): void {
    const near = lights
      .filter((l) => l.x > -l.radius && l.y > -l.radius && l.x < width + l.radius && l.y < height + l.radius)
      .toSorted((a, b) => Math.hypot(a.x - width / 2, a.y - height / 2) - Math.hypot(b.x - width / 2, b.y - height / 2))
      .slice(0, MAX_LIGHTS)
      .map((l, i) => {
        const row = this.#reach.subarray(i * RAYS, (i + 1) * RAYS);
        const shaded = !!walls && cast(walls, l.at.x, l.at.y, l.radius / ART, row);
        if (shaded) for (let k = 0; k < RAYS; k++) row[k]! *= ART;
        return { ...l, shaded, strength: l.strength * dark };
      });
    if (near.some((l) => l.shaded)) this.#reachSource.update();
    const offset = [((origin[0] % 4096) + 4096) % 4096, ((origin[1] % 4096) + 4096) % 4096] as const;
    this.#multiply.draw(renderer, width, height, { lights: near, offset, dark: multiply, lit: [1, 0.88, 0.66], fog: [fog.drift, 0.72, 0, fog.amount * 0.6] });
    this.#add.view.visible = glowing;
    if (!glowing) return;
    const glow = dark * 0.3;
    const lift = (i: 0 | 1 | 2): number => add[i] + flash * 0.4;
    this.#add.draw(renderer, width, height, { lights: near, offset, dark: [lift(0), lift(1), lift(2)], lit: [glow, glow * 0.46, glow * 0.06], fog: [fog.drift, 0.3, 0, fog.amount * 0.75] });
  }
}
