import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  BackSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  SkinnedMesh,
} from 'three';
import type { ShadowIndexRequest, ShadowIndexResponse } from '../workers/shadowIndexProtocol';
import {
  REDRAW_WAIT_MS,
  SHADOW_OFFSET_FACTOR,
  SHADOW_OFFSET_UNITS,
  STAND_IN_MIN_TRIANGLES,
  installShadowIndex,
  needsShadowStandIn,
  redrawShadowsSoon,
  setShadowStandIns,
  shadowIndexFor,
} from './shadowIndex';

class FakeWorker {
  static all: FakeWorker[] = [];
  static throws = false;
  posted: ShadowIndexRequest[] = [];
  transfers: Transferable[][] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<ShadowIndexResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  constructor() {
    if (FakeWorker.throws) throw new Error('blocked');
    FakeWorker.all.push(this);
  }
  postMessage(m: ShadowIndexRequest, transfer: Transferable[]) {
    this.posted.push(m);
    this.transfers.push(transfer);
  }
  terminate() {
    this.terminated = true;
  }
  /** Answers the newest request with `triangles` triangles. */
  done(triangles: number) {
    const { jobId } = this.posted.at(-1)!;
    const indices = new Uint32Array(triangles * 3);
    this.onmessage?.({ data: { type: 'done', jobId, indices } } as never);
  }
}

beforeEach(() => {
  FakeWorker.all = [];
  FakeWorker.throws = false;
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A non-indexed geometry of `triangles` triangles, or an indexed one over three vertices. */
function geometry(triangles = 4, indexed = true): BufferGeometry {
  const g = new BufferGeometry();
  const n = indexed ? 3 : triangles * 3;
  g.setAttribute(
    'position',
    new BufferAttribute(
      Float32Array.from({ length: n * 3 }, (_, i) => i),
      3,
    ),
  );
  if (indexed) g.setIndex(new BufferAttribute(new Uint16Array(triangles * 3).fill(2), 1));
  return g;
}

describe('needsShadowStandIn', () => {
  const heavy = () => new Mesh(geometry(50_000), new MeshStandardMaterial());

  it('takes a heavy plain mesh only', () => {
    expect(STAND_IN_MIN_TRIANGLES).toBe(50_000);
    expect(needsShadowStandIn(heavy())).toBe(true);
    expect(needsShadowStandIn(new Mesh(geometry(49_999), new MeshStandardMaterial()))).toBe(false);
    expect(needsShadowStandIn(new Mesh(new BoxGeometry(), new MeshStandardMaterial()))).toBe(false);
  });

  it('skips skinned, morphed, grouped, cut-out and multi-material meshes', () => {
    expect(needsShadowStandIn(new SkinnedMesh(geometry(50_000)))).toBe(false);
    const morphed = heavy();
    morphed.geometry.morphAttributes.position = [new BufferAttribute(new Float32Array(9), 3)];
    expect(needsShadowStandIn(morphed)).toBe(false);
    const grouped = heavy();
    grouped.geometry.addGroup(0, 3, 0);
    expect(needsShadowStandIn(grouped)).toBe(false);
    expect(needsShadowStandIn(new Mesh(geometry(50_000), [new MeshStandardMaterial()]))).toBe(
      false,
    );
    const leaves = new MeshStandardMaterial({ alphaTest: 0.5 });
    expect(needsShadowStandIn(new Mesh(geometry(50_000), leaves))).toBe(false);
  });

  it('skips everything without Worker support', () => {
    vi.stubGlobal('Worker', undefined);
    expect(needsShadowStandIn(heavy())).toBe(false);
  });
});

describe('shadowIndexFor', () => {
  it('runs one job per geometry and sends copies, leaving the live arrays attached', async () => {
    const g = geometry(8);
    const a = shadowIndexFor(g);
    expect(shadowIndexFor(g)).toBe(a);
    const w = FakeWorker.all[0]!;
    expect(FakeWorker.all).toHaveLength(1);
    const sent = w.posted[0]!;
    expect(sent.positions.buffer).not.toBe(g.getAttribute('position').array.buffer);
    expect(sent.indices).toEqual(new Uint32Array(24).fill(2));
    expect(w.transfers[0]).toEqual([sent.positions.buffer, sent.indices.buffer]);
    expect(g.getAttribute('position').array).toHaveLength(9);
    expect(g.index!.array).toHaveLength(24);
    w.done(2);
    expect((await a)!.count).toBe(6);
    expect(w.terminated).toBe(true);
  });

  it('queues beyond the pool size and reuses a worker until the queue is empty', async () => {
    // four cores: two workers
    const jobs = [1, 2, 3].map(() => shadowIndexFor(geometry(8)));
    expect(FakeWorker.all).toHaveLength(2);
    const [first, second] = FakeWorker.all as [FakeWorker, FakeWorker];
    first.done(1);
    expect(first.posted).toHaveLength(2);
    second.done(1);
    expect(second.terminated).toBe(true);
    first.done(1);
    expect(first.terminated).toBe(true);
    expect((await Promise.all(jobs)).every((i) => i !== null)).toBe(true);
  });

  it('keeps the full index when the result saves less than half or is empty', async () => {
    const poor = shadowIndexFor(geometry(8));
    FakeWorker.all[0]!.done(5);
    expect(await poor).toBeNull();
    const empty = shadowIndexFor(geometry(8));
    FakeWorker.all[1]!.done(0);
    expect(await empty).toBeNull();
  });

  it('keeps the full index when the worker fails, and carries on with the queue', async () => {
    const jobs = [1, 2, 3, 4].map(() => shadowIndexFor(geometry(8)));
    const [first, second] = FakeWorker.all as [FakeWorker, FakeWorker];
    first.onerror?.({ message: 'boom' } as ErrorEvent);
    expect(first.terminated).toBe(true);
    // a new worker takes the waiting job
    expect(FakeWorker.all).toHaveLength(3);
    second.onmessage?.({ data: { type: 'error', jobId: 0, message: 'out of memory' } } as never);
    FakeWorker.all[2]!.onmessageerror?.();
    second.done(1);
    const [a, b, c, d] = await Promise.all(jobs);
    expect([a, b, c]).toEqual([null, null, null]);
    expect(d).not.toBeNull();
  });

  it('keeps the full index when no worker can be made', async () => {
    FakeWorker.throws = true;
    expect(await shadowIndexFor(geometry(8))).toBeNull();
  });

  it('reads interleaved and quantised positions, and numbers a non-indexed mesh', async () => {
    const g = new BufferGeometry();
    // two values of padding between normalised 16 bit positions
    const data = new Int16Array([32767, 0, 0, 9, 9, 0, 32767, 0, 9, 9, 0, 0, -32767, 9, 9]);
    const buffer = new InterleavedBuffer(data, 5);
    g.setAttribute('position', new InterleavedBufferAttribute(buffer, 3, 0, true));
    const job = shadowIndexFor(g);
    const sent = FakeWorker.all[0]!.posted[0]!;
    expect(sent.positions).toEqual(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, -1]));
    expect(sent.indices).toEqual(new Uint32Array([0, 1, 2]));
    expect(data).toHaveLength(15);
    FakeWorker.all[0]!.done(0);
    await job;
  });
});

describe('installShadowIndex', () => {
  const run = (mesh: Mesh, hook: 'onBeforeShadow' | 'onAfterShadow') =>
    (mesh[hook] as (...a: unknown[]) => void)(null, mesh, null, null, mesh.geometry);
  const render = (mesh: Mesh) =>
    (mesh.onBeforeRender as (...a: unknown[]) => void)(null, null, null, mesh.geometry);
  const standIn = new BufferAttribute(new Uint32Array(3), 1);

  for (const indexed of [true, false]) {
    it(`swaps the index for the shadow draw only (${indexed ? 'indexed' : 'non-indexed'})`, () => {
      const mesh = new Mesh(geometry(4, indexed));
      const full = mesh.geometry.index;
      installShadowIndex(mesh, standIn);
      run(mesh, 'onBeforeShadow');
      expect(mesh.geometry.index).toBe(standIn);
      run(mesh, 'onAfterShadow');
      expect(mesh.geometry.index).toBe(full);
    });

    it(`restores after a shadow draw that threw (${indexed ? 'indexed' : 'non-indexed'})`, () => {
      const g = geometry(4, indexed);
      const [mesh, copy] = [new Mesh(g), new Mesh(g)];
      const full = g.index;
      installShadowIndex(mesh, standIn);
      installShadowIndex(copy, standIn);
      run(mesh, 'onBeforeShadow');
      // the copy must not take the stand-in for the original
      run(copy, 'onBeforeShadow');
      run(copy, 'onAfterShadow');
      expect(g.index).toBe(full);
      run(mesh, 'onBeforeShadow');
      render(copy);
      expect(g.index).toBe(full);
    });
  }

  it('draws the full geometry while switched off', () => {
    const mesh = new Mesh(geometry(4));
    const full = mesh.geometry.index;
    installShadowIndex(mesh, standIn);
    setShadowStandIns(false);
    run(mesh, 'onBeforeShadow');
    expect(mesh.geometry.index).toBe(full);
    setShadowStandIns(true);
  });
});

describe('the depth offset of a double-sided stand-in', () => {
  const standIn = new BufferAttribute(new Uint32Array(3), 1);
  const depth = () => new MeshDepthMaterial({ polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  const values = (m: MeshDepthMaterial) => [
    m.polygonOffset,
    m.polygonOffsetFactor,
    m.polygonOffsetUnits,
  ];
  const offsetOn = [true, SHADOW_OFFSET_FACTOR, SHADOW_OFFSET_UNITS];
  const install = (side: typeof DoubleSide | typeof FrontSide | typeof BackSide) => {
    const mesh = new Mesh(geometry(4), new MeshStandardMaterial({ side }));
    installShadowIndex(mesh, standIn);
    return mesh;
  };
  const run = (mesh: Mesh, hook: 'onBeforeShadow' | 'onAfterShadow', m: MeshDepthMaterial) =>
    (mesh[hook] as (...a: unknown[]) => void)(null, mesh, null, null, mesh.geometry, m, null);

  it('is set for the draw of a double-sided material and put back after it', () => {
    const [mesh, m] = [install(DoubleSide), depth()];
    run(mesh, 'onBeforeShadow', m);
    expect(values(m)).toEqual(offsetOn);
    run(mesh, 'onAfterShadow', m);
    expect(values(m)).toEqual([false, 1, 2]);
  });

  it('is not set for front- or back-sided materials, or with stand-ins off', () => {
    const m = depth();
    for (const side of [FrontSide, BackSide] as const) {
      run(install(side), 'onBeforeShadow', m);
      expect(values(m)).toEqual([false, 1, 2]);
    }
    setShadowStandIns(false);
    run(install(DoubleSide), 'onBeforeShadow', m);
    expect(values(m)).toEqual([false, 1, 2]);
    setShadowStandIns(true);
  });

  it('is put back after a draw that threw, before the next render', async () => {
    const [mesh, m] = [install(DoubleSide), depth()];
    run(mesh, 'onBeforeShadow', m);
    await Promise.resolve();
    expect(values(m)).toEqual([false, 1, 2]);
  });

  it('never takes its own values for the previous ones', () => {
    const [mesh, m, other] = [install(DoubleSide), depth(), depth()];
    run(mesh, 'onBeforeShadow', m);
    run(mesh, 'onBeforeShadow', m);
    run(mesh, 'onBeforeShadow', other);
    expect(values(m)).toEqual([false, 1, 2]);
    run(mesh, 'onAfterShadow', other);
    expect(values(other)).toEqual([false, 1, 2]);
  });
});

describe('redrawShadowsSoon', () => {
  it('redraws at once when nothing else is being built', async () => {
    const redraw = vi.fn();
    redrawShadowsSoon(redraw);
    redrawShadowsSoon(redraw);
    await Promise.resolve();
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it('gathers redraws while jobs run, and waits no longer than the limit', async () => {
    vi.useFakeTimers();
    const redraw = vi.fn();
    const job = shadowIndexFor(geometry(8));
    redrawShadowsSoon(redraw);
    redrawShadowsSoon(redraw);
    expect(redraw).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REDRAW_WAIT_MS);
    expect(redraw).toHaveBeenCalledTimes(1);
    FakeWorker.all[0]!.done(1);
    await job;
  });

  it('redraws when the queue empties, without a request for the last job', async () => {
    vi.useFakeTimers();
    const redraw = vi.fn();
    const job = shadowIndexFor(geometry(8));
    redrawShadowsSoon(redraw);
    FakeWorker.all[0]!.done(1);
    await job;
    vi.advanceTimersByTime(0);
    expect(redraw).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REDRAW_WAIT_MS);
    expect(redraw).toHaveBeenCalledTimes(1);
  });
});
