// Writes sofa.glb: a single box 1.6 x 0.7 x 0.6 m (x, z, y) with normals, no dependencies.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [W, D, H] = [1.6, 0.7, 0.6];
const hx = W / 2;
const hz = D / 2;

// Six faces, four vertices each, wound counter-clockwise from outside.
const faces = [
  {
    n: [0, 1, 0],
    v: [
      [-hx, H, hz],
      [hx, H, hz],
      [hx, H, -hz],
      [-hx, H, -hz],
    ],
  },
  {
    n: [0, -1, 0],
    v: [
      [-hx, 0, -hz],
      [hx, 0, -hz],
      [hx, 0, hz],
      [-hx, 0, hz],
    ],
  },
  {
    n: [1, 0, 0],
    v: [
      [hx, 0, hz],
      [hx, 0, -hz],
      [hx, H, -hz],
      [hx, H, hz],
    ],
  },
  {
    n: [-1, 0, 0],
    v: [
      [-hx, 0, -hz],
      [-hx, 0, hz],
      [-hx, H, hz],
      [-hx, H, -hz],
    ],
  },
  {
    n: [0, 0, 1],
    v: [
      [-hx, 0, hz],
      [hx, 0, hz],
      [hx, H, hz],
      [-hx, H, hz],
    ],
  },
  {
    n: [0, 0, -1],
    v: [
      [hx, 0, -hz],
      [-hx, 0, -hz],
      [-hx, H, -hz],
      [hx, H, -hz],
    ],
  },
];

const positions = new Float32Array(faces.flatMap((f) => f.v.flat()));
const normals = new Float32Array(faces.flatMap((f) => f.v.flatMap(() => f.n)));
const indices = new Uint16Array(faces.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));

const bin = Buffer.concat([
  Buffer.from(positions.buffer),
  Buffer.from(normals.buffer),
  Buffer.from(indices.buffer),
]);
const json = {
  asset: { version: '2.0', generator: 'make-sofa-glb.mjs' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'sofa' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [
    {
      pbrMetallicRoughness: {
        baseColorFactor: [0.45, 0.5, 0.62, 1],
        metallicFactor: 0,
        roughnessFactor: 0.9,
      },
    },
  ],
  accessors: [
    {
      bufferView: 0,
      componentType: 5126,
      count: 24,
      type: 'VEC3',
      min: [-hx, 0, -hz],
      max: [hx, H, hz],
    },
    { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
    { buffer: 0, byteOffset: positions.byteLength, byteLength: normals.byteLength, target: 34962 },
    {
      buffer: 0,
      byteOffset: positions.byteLength + normals.byteLength,
      byteLength: indices.byteLength,
      target: 34963,
    },
  ],
  buffers: [{ byteLength: bin.length }],
};

const pad = (buf, byte) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, byte)]);
const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 0x20);
const binChunk = pad(bin, 0);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // "glTF"
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
const chunkHead = (len, type) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(len, 0);
  b.writeUInt32LE(type, 4);
  return b;
};
const glb = Buffer.concat([
  header,
  chunkHead(jsonChunk.length, 0x4e4f534a),
  jsonChunk,
  chunkHead(binChunk.length, 0x004e4942),
  binChunk,
]);
writeFileSync(join(import.meta.dirname, 'sofa.glb'), glb);
console.log(`wrote sofa.glb (${glb.length} bytes)`);
