import { expect, test, type Page } from '@playwright/test';
import { drawStandardRoom, openApp, pickObject, project, tool, waitSaved } from './helpers';

const readCamera = (page: Page) => page.evaluate(() => window.__RP_TEST__.camera());

/**
 * The 3D camera, once the scene is up: the canvas element can be on screen a little before the
 * 3D scene has mounted and handed its state to the test hook, which reads null until then.
 */
async function camera(page: Page) {
  await expect.poll(async () => (await readCamera(page)) !== null).toBe(true);
  return (await readCamera(page))!;
}

// The standard room: centre lines from (1000, 1000) to (5100, 4600), 100 mm walls, so the room
// side runs from 1050 to 5050 across and 1050 to 4550 down; its middle is (3050, 2800).
const MID = { x: 3050, z: 2800 };
const EAST_FACE = 5050;
const CLEARANCE = 250;

/** Moves the pointer over the middle of the 3D view, so the walk keys go to it. */
async function hoverView(page: Page) {
  const box = (await page.getByTestId('viewport3d').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

// Quality 2 draws no effect composer. These specs drive the cameras and the 3D move, not the
// effects (lighting.spec.ts checks ambient occlusion in every camera); on the suite's software
// renderer every composed frame is slow enough to push a spec past its time budget on CI.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rp.quality', '2'));
});

test('the 3D view switches between orbit, top-down and walk cameras', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await tool(page, 'select');
  const history = await page.evaluate(() => window.__RP_TEST__.getHistory());

  // orbit: looking down at the room from the side
  await expect(page.getByTestId('camera-orbit')).toHaveAttribute('aria-pressed', 'true');
  const orbit = await camera(page);
  expect(orbit.mode).toBe('orbit');
  expect(orbit.direction.y).toBeLessThan(-0.1);
  expect(Math.hypot(orbit.direction.x, orbit.direction.z)).toBeGreaterThan(0.1);

  // top: straight down over the middle of the plan, plan north at the top of the screen
  await page.getByTestId('camera-top').click();
  await expect(page.getByTestId('camera-top')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await camera(page)).mode).toBe('top');
  const top = await camera(page);
  expect(top.direction.y).toBeCloseTo(-1, 6);
  expect(top.up).toEqual({ x: 0, y: 0, z: -1 });
  expect(top.position.x).toBeCloseTo(MID.x, 3);
  expect(top.position.z).toBeCloseTo(MID.z, 3);
  // every wall node is in view at floor level
  const tan = Math.tan(((top.fov! / 2) * Math.PI) / 180);
  for (const n of Object.values((await project(page)).nodes)) {
    expect(Math.abs(n.pos.x - top.position.x)).toBeLessThan(top.position.y * tan * top.aspect!);
    expect(Math.abs(n.pos.y - top.position.z)).toBeLessThan(top.position.y * tan);
  }

  // walk: at eye height in the middle of the room, looking along its longer side (east)
  await page.getByTestId('camera-walk').click();
  await expect.poll(async () => (await camera(page)).mode).toBe('walk');
  const start = await camera(page);
  expect(start.position.y).toBeCloseTo(1600, 3);
  expect(start.position.x).toBeCloseTo(MID.x, 3);
  expect(start.position.z).toBeCloseTo(MID.z, 3);
  expect(start.direction.x).toBeCloseTo(1, 6);
  await expect(page.getByTestId('walk-hint')).toBeVisible();

  // holding W walks forward; it does not pick the wall tool
  await hoverView(page);
  await page.keyboard.down('w');
  await expect.poll(async () => (await camera(page)).position.x).toBeGreaterThan(MID.x + 200);
  await page.keyboard.up('w');
  const walked = await camera(page);
  expect(walked.position.y).toBeCloseTo(1600, 3);
  expect(walked.position.z).toBeCloseTo(MID.z, 3);
  expect(await page.evaluate(() => window.__RP_TEST__.getUi().tool)).toBe('select');

  // it stops once the key is up
  await page.waitForTimeout(300);
  const still = (await camera(page)).position.x;
  await page.waitForTimeout(300);
  expect((await camera(page)).position.x).toBe(still);

  // walking on stops the clearance away from the east wall
  await page.keyboard.down('w');
  await expect
    .poll(async () => (await camera(page)).position.x, { timeout: 20_000 })
    .toBeGreaterThan(EAST_FACE - CLEARANCE - 1);
  await page.waitForTimeout(500);
  expect((await camera(page)).position.x).toBeLessThanOrEqual(EAST_FACE - CLEARANCE + 0.01);
  await page.keyboard.up('w');

  // back to orbit: a framed view from the side again
  await page.getByTestId('camera-orbit').click();
  await expect.poll(async () => (await camera(page)).mode).toBe('orbit');
  const back = await camera(page);
  expect(back.up).toEqual({ x: 0, y: 1, z: 0 });
  expect(back.direction.y).toBeLessThan(-0.1);
  // framed on the room: the view's centre is the middle of the plan
  const t = -back.position.y / back.direction.y;
  expect(back.position.x + t * back.direction.x).toBeCloseTo(MID.x, 0);
  expect(back.position.z + t * back.direction.z).toBeCloseTo(MID.z, 0);
  // switching and walking stored nothing: no history entry
  expect(await page.evaluate(() => window.__RP_TEST__.getHistory())).toEqual(history);
});

test('a phone walks through with the on-screen buttons', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await waitSaved(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId('phone-shell')).toBeVisible();
  await page.waitForFunction(() => !!window.__RP_TEST__ && window.__RP_TEST__.bootstrapped());
  await expect(page.getByTestId('viewport3d').locator('canvas')).toBeVisible();

  await page.getByTestId('camera-walk').click();
  await expect.poll(async () => (await camera(page)).mode).toBe('walk');
  await expect.poll(async () => (await camera(page)).position.y).toBeCloseTo(1600, 3);
  const start = (await camera(page)).position.x;

  const forward = (await page.getByTestId('walk-forward').boundingBox())!;
  await page.mouse.move(forward.x + forward.width / 2, forward.y + forward.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await camera(page)).position.x).toBeGreaterThan(start + 200);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const stopped = (await camera(page)).position.x;
  await page.waitForTimeout(300);
  expect((await camera(page)).position.x).toBe(stopped);
});

test('an object moves in 3D from the top view, and walking disarms it', async ({ page }) => {
  await openApp(page);
  await drawStandardRoom(page);
  await page.getByTestId('sky-fold').click();
  await tool(page, 'select');
  await pickObject(page, 'cabinet');
  const [object] = Object.values((await project(page)).objects);
  const id = object!.id;
  const position = async () => (await project(page)).objects[id]!.position;
  const start = await position();

  await page.getByTestId('camera-top').click();
  await expect.poll(async () => (await camera(page)).mode).toBe('top');
  const at = async () => {
    await expect
      .poll(() => page.evaluate((i) => window.__RP_TEST__.objectClientPoint(i), id))
      .not.toBeNull();
    return (await page.evaluate((i) => window.__RP_TEST__.objectClientPoint(i), id))!;
  };
  const p1 = await at();
  await page.mouse.dblclick(p1.x, p1.y);
  await expect.poll(() => page.evaluate(() => window.__RP_TEST__.getUi().armedObject)).toBe(id);
  const p2 = await at();
  await page.mouse.move(p2.x, p2.y);
  await page.mouse.down();
  await page.mouse.move(p2.x + 60, p2.y + 40, { steps: 8 });
  await page.mouse.up();
  const moved = await position();
  // screen right is plan +x and screen down is plan +y
  expect(moved.x).toBeGreaterThan(start.x + 100);
  expect(moved.z).toBeGreaterThan(start.z + 50);

  await page.getByTestId('camera-walk').click();
  await expect.poll(() => page.evaluate(() => window.__RP_TEST__.getUi().armedObject)).toBeNull();
});
