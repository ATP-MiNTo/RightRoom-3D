import type { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The one GLTFLoader the app uses, set up to read Draco and Meshopt compressed models. Everything
 * heavy is imported on first use, so none of it is in the entry chunk:
 * - Draco: the glTF decoder (wrapper script and wasm) is copied to the app's own origin by Vite
 *   (`?url`), never fetched from a CDN. One DRACOLoader is shared, because each one spawns up to
 *   four decode workers.
 * - Meshopt: the decoder module carries its wasm inline; `ready` resolves once it is compiled.
 */

/** Extensions a model may require that the loader above can handle without further setup. */
const SUPPORTED_REQUIRED = new Set([
  'KHR_binary_glTF',
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'KHR_meshopt_compression',
  'KHR_lights_punctual',
  'KHR_materials_clearcoat',
  'KHR_materials_dispersion',
  'KHR_materials_ior',
  'KHR_materials_sheen',
  'KHR_materials_specular',
  'KHR_materials_transmission',
  'KHR_materials_iridescence',
  'KHR_materials_anisotropy',
  'KHR_materials_unlit',
  'KHR_materials_volume',
  'KHR_materials_emissive_strength',
  'KHR_texture_transform',
  'KHR_mesh_quantization',
  'EXT_materials_bump',
  'EXT_texture_webp',
  'EXT_texture_avif',
  'EXT_mesh_gpu_instancing',
]);

/** `extensionsRequired` from the JSON chunk of a .glb; empty when the header cannot be read. */
export function requiredExtensions(buffer: ArrayBuffer): string[] {
  try {
    const view = new DataView(buffer);
    const JSON_CHUNK = 0x4e4f534a;
    if (buffer.byteLength < 20 || view.getUint32(16, true) !== JSON_CHUNK) return [];
    const length = view.getUint32(12, true);
    const text = new TextDecoder().decode(new Uint8Array(buffer, 20, length));
    const json = JSON.parse(text) as { extensionsRequired?: unknown };
    return Array.isArray(json.extensionsRequired)
      ? json.extensionsRequired.filter((e): e is string => typeof e === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Throws a plain error naming each extension the model needs that cannot be decoded. */
export function assertDecodable(buffer: ArrayBuffer): void {
  const missing = requiredExtensions(buffer).filter((e) => !SUPPORTED_REQUIRED.has(e));
  if (missing.length === 0) return;
  throw new Error(
    `this model needs the ${missing.join(', ')} extension${missing.length === 1 ? '' : 's'}, which cannot be loaded yet`,
  );
}

let loader: Promise<GLTFLoader> | null = null;

async function createLoader(): Promise<GLTFLoader> {
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }, js, wasm] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/loaders/DRACOLoader.js'),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    import('three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'),
    import('three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'),
  ]);
  const draco = new DRACOLoader().setDecoderPath({ js: js.default, wasm: wasm.default });
  await MeshoptDecoder.ready;
  return new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
}

/** The shared loader, created on first use. A failed setup is not kept, so the next call retries. */
export function gltfLoader(): Promise<GLTFLoader> {
  if (!loader) {
    const pending = createLoader();
    loader = pending;
    pending.catch(() => {
      if (loader === pending) loader = null;
    });
  }
  return loader;
}

/** Parses an embedded .glb, including Draco and Meshopt compressed ones. */
export async function loadGltf(buffer: ArrayBuffer): Promise<GLTF> {
  assertDecodable(buffer);
  const l = await gltfLoader();
  return l.parseAsync(buffer.slice(0), '');
}

/** Drops the shared loader. For tests. */
export function resetGltfLoader(): void {
  loader = null;
}
