import { expect, test, type Page } from '@playwright/test';
import { clickAddLamp, drawStandardRoom, imageDiff, openApp, project } from './helpers';

/** A sphere of 1 m across as a GLB, standing on the origin. */
function sphereGlb(wide: number, high: number, doubleSided = false): Buffer {
  const count = (wide + 1) * (high + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let y = 0; y <= high; y++) {
    for (let x = 0; x <= wide; x++) {
      const [u, v] = [(x / wide) * 2 * Math.PI, (y / high) * Math.PI];
      const n = [-Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)] as const;
      const at = (y * (wide + 1) + x) * 3;
      normals.set(n, at);
      positions.set([n[0] / 2, n[1] / 2 + 0.5, n[2] / 2], at);
    }
  }
  const index: number[] = [];
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      const a = y * (wide + 1) + x;
      const b = a + wide + 1;
      if (y > 0) index.push(a + 1, a, b + 1);
      if (y < high - 1) index.push(a, b, b + 1);
    }
  }
  const indices = new Uint32Array(index);
  const bin = Buffer.concat([positions, normals, indices].map((a) => Buffer.from(a.buffer)));
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [
        { primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] },
      ],
      // not glTF's default, which is fully metallic and shows little of a shadow
      materials: [{ doubleSided, pbrMetallicRoughness: { metallicFactor: 0 } }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count,
          type: 'VEC3',
          min: [-0.5, 0, -0.5],
          max: [0.5, 1, 0.5],
        },
        { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
        { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
        { buffer: 0, byteOffset: positions.byteLength, byteLength: normals.byteLength },
        {
          buffer: 0,
          byteOffset: positions.byteLength + normals.byteLength,
          byteLength: indices.byteLength,
        },
      ],
      buffers: [{ byteLength: bin.length }],
    }),
  );
  const chunk = (type: number, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  const text = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
}

const TRIANGLES = 2 * 320 * 255;
const BOX = { minX: 800, minY: 800, maxX: 5200, maxY: 4700 };

/** A room with the sphere off its middle and a ceiling lamp, nothing selected. */
async function sphereRoom(page: Page, doubleSided: boolean) {
  await openApp(page);
  await drawStandardRoom(page);

  await page.getByTestId('import-glb-input').setInputFiles({
    name: 'sphere.glb',
    mimeType: 'model/gltf-binary',
    buffer: sphereGlb(320, 256, doubleSided),
  });
  await expect(page.getByTestId('glb-triangles')).toBeVisible();
  await page.getByTestId('glb-confirm').click();
  await expect(page.getByTestId('object-panel')).toBeVisible();
  // off the middle, where the lamp goes, so that its shadow shows from above
  for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight');
  await clickAddLamp(page, 'ceiling');
  await expect.poll(async () => Object.keys((await project(page)).lights).length).toBe(1);
  await page.evaluate(() => window.__RP_TEST__.getUi().select('object', []));
}

/** Triangles of one redraw of all shadow maps, and of the frame without it. */
async function draws(page: Page) {
  const s = (await page.evaluate(() => window.__RP_TEST__.renderStats()))!;
  return { shadow: s.triangles - s.orbitTriangles, camera: s.orbitTriangles };
}

/** The view from above over `box`, its shadows drawn from the stand-ins or the full geometry. */
async function probe(page: Page, box: typeof BOX, standIns: boolean) {
  await page.evaluate(
    (shadowStandIns) => window.__RP_TEST__.perfSwitches({ shadowStandIns }),
    standIns,
  );
  return (await page.evaluate((b) => window.__RP_TEST__.topDownProbe(b, [], true), box))!.image!;
}

test('a heavy model casts its shadows from a simplified stand-in', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await sphereRoom(page, false);

  // the model is parsed and in view: the camera pass draws all of it
  await expect.poll(async () => (await draws(page)).camera).toBeGreaterThanOrEqual(TRIANGLES);
  // the stand-in is in: shadows are drawn, with far fewer triangles than one face of the model
  await expect.poll(async () => (await draws(page)).shadow).toBeGreaterThan(10_000);
  const standIn = await draws(page);
  expect(standIn.shadow).toBeLessThan(TRIANGLES);
  expect(standIn.camera).toBeGreaterThanOrEqual(TRIANGLES);

  const simplified = await probe(page, BOX, true);
  const full = await probe(page, BOX, false);
  const fullDraws = await draws(page);
  await probe(page, BOX, true);
  expect(fullDraws.shadow).toBeGreaterThanOrEqual(TRIANGLES);
  expect(fullDraws.shadow).toBeGreaterThan(standIn.shadow * 3);
  const diff = await imageDiff(page, simplified, full);
  console.log(
    `[perf] shadow-stand-ins: ${JSON.stringify({ standIn, full: fullDraws, diff, TRIANGLES })}`,
  );
  expect(diff.off).toBeLessThan(0.005);
  expect(errors).toEqual([]);
});

test('a double-sided heavy model shades itself no more than a single-sided one', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  /** A close view of the sphere once its stand-in casts, or with its full geometry. */
  const view = async (on: Page, doubleSided: boolean, standIns: boolean) => {
    await sphereRoom(on, doubleSided);
    await expect.poll(async () => (await draws(on)).camera).toBeGreaterThanOrEqual(TRIANGLES);
    await expect.poll(async () => (await draws(on)).shadow).toBeGreaterThan(10_000);
    expect((await draws(on)).shadow).toBeLessThan(TRIANGLES);
    const { x, z } = Object.values((await project(on)).objects)[0]!.position;
    const box = { minX: x - 700, minY: z - 700, maxX: x + 700, maxY: z + 700 };
    return probe(on, box, standIns);
  };
  const doubleSided = await view(page, true, true);
  // the reference: the single-sided model casts its back faces, from its full geometry
  const context = await browser.newContext();
  const singleSided = await view(await context.newPage(), false, false);
  const diff = await imageDiff(page, doubleSided, singleSided);
  await context.close();
  console.log(`[perf] shadow-stand-ins double-sided: ${JSON.stringify(diff)}`);
  expect(diff.off).toBeLessThan(0.005);
  // the blotches are mostly faint: without the offset the mean difference is about 2.7 of 255
  expect(diff.mean).toBeLessThan(0.5);
});
