import { type Pos, type Vec, WORLD_TILES, clampY, isLevel, wrapX } from '../coords.ts';

/** The only error a decoder or an encoder throws. */
export class ProtocolError extends Error {
  override name = 'ProtocolError';
}
const fail = (why: string): never => {
  throw new ProtocolError(why);
};

const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export class Writer {
  #buf = new Uint8Array(256);
  #view = new DataView(this.#buf.buffer);
  length = 0;

  /** Reserves n bytes and returns the offset of the first one. */
  #grow(n: number): number {
    const at = this.length;
    this.length += n;
    if (this.length > this.#buf.length) {
      const next = new Uint8Array(Math.max(this.length, this.#buf.length * 2));
      next.set(this.#buf.subarray(0, at));
      this.#buf = next;
      this.#view = new DataView(next.buffer);
    }
    return at;
  }
  u8(v: number): void {
    const at = this.#grow(1);
    this.#buf[at] = v;
  }
  u16(v: number): void {
    const at = this.#grow(2);
    this.#view.setUint16(at, v);
  }
  u32(v: number): void {
    const at = this.#grow(4);
    this.#view.setUint32(at, v);
  }
  f32(v: number): void {
    const at = this.#grow(4);
    this.#view.setFloat32(at, v);
  }
  varint(v: number): void {
    let rest = v;
    while (rest >= 128) {
      this.u8((rest % 128) + 128);
      rest = Math.floor(rest / 128);
    }
    this.u8(rest);
  }
  /** Appends bytes that are already encoded: this is how one entity delta is shared between viewers. */
  raw(bytes: Uint8Array): void {
    const at = this.#grow(bytes.length);
    this.#buf.set(bytes, at);
  }
  /** A copy: the writer can be reset and reused. */
  finish(): Uint8Array<ArrayBuffer> {
    return this.#buf.slice(0, this.length);
  }
  reset(): void {
    this.length = 0;
  }
}

export class Reader {
  readonly bytes: Uint8Array;
  #view: DataView;
  at = 0;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get left(): number {
    return this.bytes.length - this.at;
  }
  #take(n: number): number {
    if (n > this.left) fail('truncated');
    const at = this.at;
    this.at += n;
    return at;
  }
  u8(): number {
    return this.#view.getUint8(this.#take(1));
  }
  u16(): number {
    return this.#view.getUint16(this.#take(2));
  }
  u32(): number {
    return this.#view.getUint32(this.#take(4));
  }
  f32(): number {
    return this.#view.getFloat32(this.#take(4));
  }
  varint(): number {
    let value = 0;
    let scale = 1;
    for (let i = 0; i < 8; i++) {
      const byte = this.u8();
      value += (byte & 127) * scale;
      if (byte < 128) return Number.isSafeInteger(value) ? value : fail('varint too large');
      scale *= 128;
    }
    return fail('varint too long');
  }
  raw(n: number): Uint8Array {
    const at = this.#take(n);
    return this.bytes.subarray(at, at + n);
  }
}

export type Codec<T> = { write(w: Writer, value: T): void; read(r: Reader): T };
// `any`: a codec is invariant in T, so no narrower bound accepts them all.
// oxlint-disable-next-line typescript/no-explicit-any
export type AnyCodec = Codec<any>;
export type Infer<C> = C extends Codec<infer T> ? T : never;

function integer(min: number, max: number, write: (w: Writer, v: number) => void, read: (r: Reader) => number): Codec<number> {
  return {
    write(w, v) {
      if (!Number.isInteger(v) || v < min || v > max) fail(`${v} is not an integer in ${min}..${max}`);
      write(w, v);
    },
    read,
  };
}
export const u8 = integer(0, 0xff, (w, v) => w.u8(v), (r) => r.u8());
export const u16 = integer(0, 0xffff, (w, v) => w.u16(v), (r) => r.u16());
export const u32 = integer(0, 0xffff_ffff, (w, v) => w.u32(v), (r) => r.u32());
export const i8 = integer(-0x80, 0x7f, (w, v) => w.u8(v & 0xff), (r) => (r.u8() << 24) >> 24);
export const i16 = integer(-0x8000, 0x7fff, (w, v) => w.u16(v & 0xffff), (r) => (r.u16() << 16) >> 16);
/** Unsigned, up to 2^53 - 1. Used for ids, which come from one PostgreSQL sequence, and for timestamps in ms. */
export const varint = integer(0, Number.MAX_SAFE_INTEGER, (w, v) => w.varint(v), (r) => r.varint());

/** Column or row of a tile. `x` wraps in every computation of distance: one past the edge would pass for a tile nearby. */
export const tileIndex: Codec<number> = {
  write: (w, v) => (v < WORLD_TILES ? varint.write(w, v) : fail('outside the world')),
  read(r) {
    const v = r.varint();
    return v < WORLD_TILES ? v : fail('outside the world');
  },
};

export const f32: Codec<number> = {
  write: (w, v) => (Number.isFinite(Math.fround(v)) ? w.f32(v) : fail('not a finite f32')),
  read(r) {
    const v = r.f32();
    return Number.isFinite(v) ? v : fail('not finite');
  },
};
export const bool: Codec<boolean> = {
  write: (w, v) => w.u8(v ? 1 : 0),
  read(r) {
    const v = r.u8();
    return v > 1 ? fail('not a boolean') : v === 1;
  },
};

/** Fixed point, 1/256 tile. */
export const position: Codec<Vec> = {
  write(w, { x, y }) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) fail('not a position');
    w.u32(Math.floor(wrapX(x) * 256));
    w.u32(Math.floor(clampY(y) * 256));
  },
  read(r) {
    const x = r.u32() / 256;
    const y = r.u32() / 256;
    return x < WORLD_TILES && y < WORLD_TILES ? { x, y } : fail('outside the world');
  },
};

/** A position and its level. */
export const spot: Codec<Pos> = {
  write(w, p) {
    if (!isLevel(p.level)) fail('not a level');
    position.write(w, p);
    w.u8(p.level & 0xff);
  },
  read(r) {
    const { x, y } = position.read(r);
    const level = (r.u8() << 24) >> 24;
    return isLevel(level) ? { x, y, level } : fail('not a level');
  },
};

/** At most `max` UTF-16 units, like `maxlength` on an input. */
export const str = (max: number): Codec<string> => ({
  write(w, v) {
    if (v.length > max) fail(`string longer than ${max}`);
    const bytes = utf8.encode(v);
    w.varint(bytes.length);
    w.raw(bytes);
  },
  read(r) {
    const n = r.varint();
    if (n > max * 3) fail(`string longer than ${max}`);
    let v: string;
    try {
      v = strictUtf8.decode(r.raw(n));
    } catch (e) {
      return e instanceof ProtocolError ? fail(e.message) : fail('invalid UTF-8');
    }
    return v.length > max ? fail(`string longer than ${max}`) : v;
  },
});

export const bytes = (max: number): Codec<Uint8Array> => ({
  write(w, v) {
    if (v.length > max) fail(`more than ${max} bytes`);
    w.varint(v.length);
    w.raw(v);
  },
  read(r) {
    const n = r.varint();
    // Copied: the frame it points into may be reused.
    return n > max ? fail(`more than ${max} bytes`) : r.raw(n).slice();
  },
});

/** Exactly `count` integers, run-length encoded: terrain is made of long runs. */
export function runs<A extends Uint8Array | Uint16Array>(make: (count: number) => A, count: number): Codec<A> {
  return {
    write(w, v) {
      if (v.length !== count) fail(`expected ${count} values`);
      for (let i = 0; i < count; ) {
        let end = i + 1;
        while (end < count && v[end] === v[i]) end++;
        w.varint(end - i);
        w.varint(v[i]!);
        i = end;
      }
    },
    read(r) {
      const out = make(count);
      const max = 2 ** (out.BYTES_PER_ELEMENT * 8) - 1;
      for (let i = 0; i < count; ) {
        const n = r.varint();
        const value = r.varint();
        if (n === 0 || n > count - i || value > max) fail('bad run');
        out.fill(value, i, i + n);
        i += n;
      }
      return out;
    },
  };
}

export const array = <T>(of: Codec<T>, max: number): Codec<T[]> => ({
  write(w, v) {
    if (v.length > max) fail(`more than ${max} elements`);
    w.varint(v.length);
    for (const item of v) of.write(w, item);
  },
  read(r) {
    const n = r.varint();
    // Every element takes at least one byte, so a short frame cannot ask for a large allocation.
    if (n > max || n > r.left) fail(`more than ${max} elements`);
    const out: T[] = [];
    for (let i = 0; i < n; i++) out.push(of.read(r));
    return out;
  },
});

export const optional = <T>(of: Codec<T>): Codec<T | undefined> => ({
  write(w, v) {
    bool.write(w, v !== undefined);
    if (v !== undefined) of.write(w, v);
  },
  read: (r) => (bool.read(r) ? of.read(r) : undefined),
});

/** One of a fixed list of strings, sent as its index. */
export const oneOf = <const V extends readonly string[]>(values: V): Codec<V[number]> => ({
  write(w, v) {
    const i = values.indexOf(v);
    w.u8(i < 0 ? fail(`${v} is not one of ${values.join()}`) : i);
  },
  read: (r) => values[r.u8()] ?? fail('unknown value'),
});

type Fields = Record<string, AnyCodec>;
type OptionalKeys<F> = { [K in keyof F]: undefined extends Infer<F[K]> ? K : never }[keyof F];
export type StructOf<F> = { [K in Exclude<keyof F, OptionalKeys<F>>]: Infer<F[K]> } & { [K in OptionalKeys<F>]?: Infer<F[K]> };

export function struct<F extends Fields>(fields: F): Codec<{ [K in keyof StructOf<F>]: StructOf<F>[K] }> {
  const entries = Object.entries(fields);
  return {
    write(w, v) {
      for (const [key, codec] of entries) codec.write(w, (v as Record<string, unknown>)[key]);
    },
    read(r) {
      const out: Record<string, unknown> = {};
      for (const [key, codec] of entries) {
        const value = codec.read(r);
        if (value !== undefined) out[key] = value;
      }
      return out as never;
    },
  };
}

/** Tagged union: `{ t: 'name', ...fields }`. The tag travels as its index. */
export function union<V extends Record<string, Fields>>(variants: V): Codec<{ [K in keyof V]: { t: K } & { [P in keyof StructOf<V[K]>]: StructOf<V[K]>[P] } }[keyof V]> {
  const names = Object.keys(variants);
  const codecs = names.map((name) => struct(variants[name]!) as AnyCodec);
  return {
    write(w, v) {
      const i = names.indexOf(v.t as string);
      w.u8(i < 0 ? fail(`unknown variant ${String(v.t)}`) : i);
      codecs[i]!.write(w, v);
    },
    read(r) {
      const i = r.u8();
      const codec = codecs[i] ?? fail('unknown variant');
      return { t: names[i], ...codec.read(r) };
    },
  };
}

type Table = Record<string, AnyCodec>;
export type Message<M extends Table> = { [K in keyof M & string]: { name: K; data: Infer<M[K]> } }[keyof M & string];

/**
 * A direction of the protocol. A message is its index in the table (u8) then its body, and is self-delimiting:
 * a frame is simply a list of messages.
 */
export function messageTable<M extends Table>(table: M) {
  const names = Object.keys(table) as (keyof M & string)[];
  if (names.length > 256) throw new Error('more than 256 messages');
  const ids = new Map(names.map((name, i) => [name, i]));
  const encode = <K extends keyof M & string>(name: K, data: Infer<M[K]>, w = new Writer()): Uint8Array<ArrayBuffer> => {
    w.u8(ids.get(name) ?? fail(`unknown message ${name}`));
    table[name]!.write(w, data);
    return w.finish();
  };
  const read = (r: Reader): Message<M> => {
    const name = names[r.u8()] ?? fail('unknown message');
    return { name, data: table[name]!.read(r) } as Message<M>;
  };
  return {
    names,
    id: (name: keyof M & string): number => ids.get(name) ?? fail(`unknown message ${name}`),
    encode,
    /** Exactly one message. */
    decode(frame: Uint8Array): Message<M> {
      const r = new Reader(frame);
      const message = read(r);
      return r.left ? fail('trailing bytes') : message;
    },
    decodeAll(frame: Uint8Array): Message<M>[] {
      const r = new Reader(frame);
      const out: Message<M>[] = [];
      while (r.left) out.push(read(r));
      return out;
    },
  };
}
