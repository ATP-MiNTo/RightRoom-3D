// Writes sofa-draco.glb and sofa-meshopt.glb: the sofa.glb box compressed with
// KHR_draco_mesh_compression and EXT_meshopt_compression. Dev only (needs the gltf-transform,
// draco3dgltf and meshoptimizer devDependencies); the outputs are committed.
//   node e2e/fixtures/make-compressed-glbs.mjs
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptEncoder } from 'meshoptimizer';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));

await MeshoptEncoder.ready;

const base = new NodeIO().registerExtensions([KHRDracoMeshCompression, EXTMeshoptCompression]);

const withDraco = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const dracoDoc = await base.read(here('sofa.glb'));
dracoDoc.createExtension(KHRDracoMeshCompression).setRequired(true);
await withDraco.write(here('sofa-draco.glb'), dracoDoc);

const withMeshopt = new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const meshoptDoc = await base.read(here('sofa.glb'));
await meshoptDoc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await withMeshopt.write(here('sofa-meshopt.glb'), meshoptDoc);
