import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { openApp, project, type RenderStats } from './helpers';

/**
 * The performance pass's measurements on the TECH_SPEC reference project (10 rooms, 300 objects,
 * 5000 history entries, see apps/web/src/test/referenceProject.ts). The runners draw with
 * SwiftShader (software GL), so the bounds here are loose regression guards, not the TECH_SPEC
 * budgets for real hardware; every measured number is printed and attached as an annotation so
 * it can be copied into docs/features/performance.md. Latencies are medians of several runs.
 */

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const round = (n: number) => Math.round(n * 10) / 10;

function report(info: TestInfo, name: string, value: unknown): void {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  console.log(`[perf] ${name}: ${text}`);
  info.annotations.push({ type: `perf:${name}`, description: text });
}

async function openReference(page: Page) {
  return page.evaluate(() => window.__RP_TEST__.loadReferenceProject());
}

/** The plain empty project the app started with, so the next open mounts every object afresh. */
async function openBlank(page: Page, blank: unknown) {
  await page.evaluate((p) => window.__RP_TEST__.loadProject(p), blank);
}

test('reference project: open time, wall edit to 3D, draw calls and orbit frame time', async ({
  page,
}, info) => {
  await openApp(page);
  const blank = await project(page);

  // Open: three runs from an empty scene, median reported.
  const opens = [];
  for (let i = 0; i < 3; i++) {
    if (i > 0) await openBlank(page, blank);
    const t = await openReference(page);
    expect(t.ok).toBe(true);
    opens.push(t);
  }
  const open = {
    openMs: round(median(opens.map((t) => t.openMs))),
    sceneMs: round(median(opens.map((t) => t.sceneMs))),
    drawnMs: round(median(opens.map((t) => t.drawnMs))),
    runs: opens.map((t) => round(t.drawnMs)),
  };
  report(info, 'open', open);
  const p = await project(page);
  expect(Object.keys(p.rooms)).toHaveLength(10);
  expect(Object.keys(p.objects)).toHaveLength(300);
  expect(await page.evaluate(() => window.__RP_TEST__.getHistory())).toEqual({
    cursor: 5000,
    lastSeq: 5000,
  });
  // software GL: generous, but far below a hang
  expect(open.drawnMs).toBeLessThanOrEqual(6000);

  // Draw calls at the default quality (3) and at the Windows desktop default (4).
  const stats: Record<number, unknown> = {};
  for (const q of [3, 4] as const) {
    await page.evaluate((level) => {
      (window.__RP_TEST__.getUi() as unknown as { setQuality: (n: number) => void }).setQuality(
        level,
      );
    }, q);
    // the effect composer of the level is built (a lazy chunk), and the shadow caster choice
    // settles in an effect. The level is reported after the composer's first frame, which
    // compiles its passes' shaders for the 300-object scene: seconds on software GL when the
    // suite runs in parallel, so the poll gets more than the default 5 s.
    await expect
      .poll(async () => (await page.evaluate(() => window.__RP_TEST__.lighting())).ao, {
        timeout: 30_000,
      })
      .toBe(q === 3 ? 'low' : 'high');
    await page.waitForTimeout(300);
    stats[q] = await page.evaluate(() => window.__RP_TEST__.renderStats());
    // counted as the app draws the frame: through the composer
    expect((stats[q] as RenderStats).composed).toBe(true);
  }
  report(info, 'render-q3', stats[3]);
  report(info, 'render-q4', stats[4]);
  const orbitCalls = (q: number) => (stats[q] as RenderStats).orbitCalls;
  expect(orbitCalls(3)).toBeLessThanOrEqual(500);
  expect(orbitCalls(4)).toBeLessThanOrEqual(500);

  // Orbit: 60 frames once around the target, at quality 3.
  await page.evaluate(() =>
    (window.__RP_TEST__.getUi() as unknown as { setQuality: (n: number) => void }).setQuality(3),
  );
  await page.waitForTimeout(300);
  const orbit = await page.evaluate(() => window.__RP_TEST__.orbitFrames(60));
  report(info, 'orbit-q3', orbit && { ...orbit, mean: round(orbit.mean), p95: round(orbit.p95) });
  expect(orbit).not.toBeNull();

  // Wall edit -> 3D: a thickness change on an interior wall, alternating, median of 6.
  const wallId = 'ref-wv-2-0';
  await page.evaluate((id) => window.__RP_TEST__.getUi().select('wall', [id]), wallId);
  const field = page.getByTestId('wall-thickness');
  await expect(field).toBeVisible();
  const latencies: number[] = [];
  for (const cm of ['12', '10', '12', '10', '12', '10']) {
    const before = await page.evaluate(() => window.__RP_TEST__.sceneVersion);
    await field.fill(cm);
    await field.press('Enter');
    await page.waitForFunction((v) => window.__RP_TEST__.sceneVersion > v, before);
    latencies.push(await page.evaluate(() => window.__RP_TEST__.lastMeshUpdateMs));
  }
  const wall = { medianMs: round(median(latencies)), runs: latencies.map(round) };
  report(info, 'wall-edit', wall);
  expect(wall.medianMs).toBeLessThanOrEqual(250);
});

/** Mean of the per-pixel largest channel difference, and the share of pixels off by more than 24. */
async function imageDiff(page: Page, a: string, b: string) {
  return page.evaluate(
    async ([x, y]) => {
      const load = async (src: string) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const [p, q] = await Promise.all([load(x), load(y)]);
      let off = 0;
      let sum = 0;
      for (let i = 0; i < p.length; i += 4) {
        const d = Math.max(
          Math.abs(p[i]! - q[i]!),
          Math.abs(p[i + 1]! - q[i + 1]!),
          Math.abs(p[i + 2]! - q[i + 2]!),
        );
        sum += d;
        if (d > 24) off++;
      }
      const n = p.length / 4;
      return { mean: sum / n, off: off / n };
    },
    [a, b] as const,
  );
}

const BOX = { minX: -200, minY: -200, maxX: 8600, maxY: 3800 };
const topDown = async (page: Page) =>
  (await page.evaluate((b) => window.__RP_TEST__.topDownProbe(b, [], true), BOX))!.image!;
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

test('batched parts and cached shadows draw the same picture as before', async ({ page }) => {
  await openApp(page);
  const blank = await project(page);
  const small = { rooms: 2, objects: 40, history: 10 };

  // the same small project with every part drawing itself, then through the batches
  await page.evaluate(() => window.__RP_TEST__.perfSwitches({ batching: false }));
  await page.evaluate((o) => window.__RP_TEST__.loadReferenceProject(o), small);
  await frames(page);
  const own = await topDown(page);
  const ownStats = (await page.evaluate(() => window.__RP_TEST__.renderStats()))!;
  await page.evaluate((p) => window.__RP_TEST__.loadProject(p), blank);
  await page.evaluate(() => window.__RP_TEST__.perfSwitches({ batching: true }));
  await page.evaluate((o) => window.__RP_TEST__.loadReferenceProject(o), small);
  await frames(page);
  const batched = await topDown(page);
  const batchedStats = (await page.evaluate(() => window.__RP_TEST__.renderStats()))!;
  const diff = await imageDiff(page, own, batched);
  report(test.info(), 'batched-vs-own', { diff, own: ownStats, batched: batchedStats });
  expect(diff.off).toBeLessThan(0.005);
  expect(batchedStats.orbitCalls).toBeLessThan(ownStats.orbitCalls);

  // a selected object draws itself (tint and outline), and goes back into its batch after
  const p = await project(page);
  const id = Object.keys(p.objects)[0]!;
  const parts = p.objects[id]!.partIds.length;
  const before = await page.evaluate(() => window.__RP_TEST__.partBatches().parts);
  await page.evaluate((o) => window.__RP_TEST__.getUi().select('object', [o]), id);
  await expect
    .poll(() => page.evaluate(() => window.__RP_TEST__.partBatches().parts))
    .toBe(before - parts);
  expect(await page.evaluate((o) => window.__RP_TEST__.objectBox(o), id)).not.toBeNull();

  // an edit redraws the cached shadow maps: the picture after a move equals one with the cache off
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await project(page)).objects[id]!.position.x)
    .toBe(p.objects[id]!.position.x + 200);
  await page.evaluate(() => window.__RP_TEST__.getUi().select('object', []));
  await expect.poll(() => page.evaluate(() => window.__RP_TEST__.partBatches().parts)).toBe(before);
  await frames(page);
  const cached = await topDown(page);
  await page.evaluate(() => window.__RP_TEST__.perfSwitches({ shadowCache: false }));
  const live = await topDown(page);
  await page.evaluate(() => window.__RP_TEST__.perfSwitches({ shadowCache: true }));
  const moved = await imageDiff(page, cached, live);
  report(test.info(), 'cached-vs-live-shadows', moved);
  expect(moved.off).toBeLessThan(0.005);
  // and the move really changed the picture
  expect((await imageDiff(page, batched, cached)).off).toBeGreaterThan(0);
});
