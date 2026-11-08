import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  draco: [] as { paths: unknown }[],
  gltf: [] as { draco?: unknown; meshopt?: unknown }[],
  parsed: [] as ArrayBuffer[],
  ready: 0,
}));

vi.mock('three/examples/jsm/loaders/DRACOLoader.js', () => ({
  DRACOLoader: class {
    rec: { paths: unknown } = { paths: null };
    constructor() {
      calls.draco.push(this.rec);
    }
    setDecoderPath(p: unknown) {
      this.rec.paths = p;
      return this;
    }
  },
}));

vi.mock('three/examples/jsm/libs/meshopt_decoder.module.js', () => ({
  MeshoptDecoder: {
    get ready() {
      calls.ready += 1;
      return Promise.resolve();
    },
  },
}));

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    rec: { draco?: unknown; meshopt?: unknown } = {};
    constructor() {
      calls.gltf.push(this.rec);
    }
    setDRACOLoader(d: unknown) {
      this.rec.draco = d;
      return this;
    }
    setMeshoptDecoder(m: unknown) {
      this.rec.meshopt = m;
      return this;
    }
    parseAsync(data: ArrayBuffer) {
      calls.parsed.push(data);
      return Promise.resolve({ scene: {} });
    }
  },
}));

const { loadGltf, requiredExtensions, resetGltfLoader } = await import('./gltfLoader');

/** A minimal .glb whose JSON chunk is `json`. */
function glb(json: object): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(20 + padded);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length);
  return out.buffer;
}

beforeEach(() => {
  calls.draco.length = 0;
  calls.gltf.length = 0;
  calls.parsed.length = 0;
  calls.ready = 0;
  resetGltfLoader();
});

describe('loadGltf', () => {
  it('creates one GLTFLoader and one DRACOLoader however many models are loaded', async () => {
    await loadGltf(glb({ asset: { version: '2.0' } }));
    await loadGltf(glb({ asset: { version: '2.0' } }));
    await Promise.all([loadGltf(glb({})), loadGltf(glb({}))]);
    expect(calls.gltf).toHaveLength(1);
    expect(calls.draco).toHaveLength(1);
    expect(calls.parsed).toHaveLength(4);
  });

  it('hands the shared Draco loader and the meshopt decoder to the GLTFLoader', async () => {
    await loadGltf(glb({}));
    expect(calls.gltf[0]!.draco).toBeDefined();
    expect(calls.gltf[0]!.meshopt).toBeDefined();
    expect(calls.ready).toBeGreaterThan(0);
  });

  it('points Draco at decoder files on the app origin, never a CDN', async () => {
    await loadGltf(glb({}));
    const paths = calls.draco[0]!.paths as { js: string; wasm: string };
    expect(paths.js).toMatch(/draco_wasm_wrapper/);
    expect(paths.wasm).toMatch(/draco_decoder.*\.wasm/);
    expect(`${paths.js} ${paths.wasm}`).not.toMatch(/https?:\/\//);
  });

  it('parses a copy of the bytes, so the stored asset is not detached', async () => {
    const data = glb({});
    await loadGltf(data);
    expect(calls.parsed[0]).not.toBe(data);
    expect(data.byteLength).toBeGreaterThan(0);
  });

  it('names an extension that is required but cannot be decoded', async () => {
    const data = glb({ extensionsRequired: ['KHR_draco_mesh_compression', 'KHR_texture_basisu'] });
    await expect(loadGltf(data)).rejects.toThrow(/KHR_texture_basisu extension/);
    expect(calls.gltf).toHaveLength(0);
  });

  it('accepts Draco and Meshopt as required extensions', async () => {
    await expect(
      loadGltf(
        glb({ extensionsRequired: ['KHR_draco_mesh_compression', 'EXT_meshopt_compression'] }),
      ),
    ).resolves.toBeDefined();
  });
});

describe('requiredExtensions', () => {
  it('reads the list and tolerates bytes that are not a glb', () => {
    expect(requiredExtensions(glb({ extensionsRequired: ['A', 'B'] }))).toEqual(['A', 'B']);
    expect(requiredExtensions(new ArrayBuffer(4))).toEqual([]);
    expect(requiredExtensions(glb({}))).toEqual([]);
  });
});
