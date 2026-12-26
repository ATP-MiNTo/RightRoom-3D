import { afterAll, describe, expect, it } from 'vitest';
import { isCheckDue, lastCheckSlotAtOrBefore, nextCheckAfter } from './check-schedule';

const HOUR = 60 * 60 * 1000;
const at = (y: number, m: number, d: number, h = 0, min = 0, ms = 0) =>
  new Date(y, m - 1, d, h, min, 0, ms).getTime();

// set before the describe blocks below build their dates
const zone = process.env.TZ;
process.env.TZ = 'Europe/Berlin';
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

describe('nextCheckAfter and lastCheckSlotAtOrBefore', () => {
  it('turns over at 03:00 local time', () => {
    const slot = at(2026, 6, 10, 3);
    expect(nextCheckAfter(slot - 1)).toBe(slot);
    expect(nextCheckAfter(slot)).toBe(at(2026, 6, 11, 3));
    expect(nextCheckAfter(slot + 1)).toBe(at(2026, 6, 11, 3));
    expect(lastCheckSlotAtOrBefore(slot - 1)).toBe(at(2026, 6, 9, 3));
    expect(lastCheckSlotAtOrBefore(slot)).toBe(slot);
    expect(lastCheckSlotAtOrBefore(slot + 1)).toBe(slot);
  });

  it('keeps 03:00 across the daylight saving changes', () => {
    // clocks go forward on 29 March 2026 and back on 25 October 2026
    expect(nextCheckAfter(at(2026, 3, 28, 3)) - at(2026, 3, 28, 3)).toBe(23 * HOUR);
    expect(nextCheckAfter(at(2026, 10, 24, 3)) - at(2026, 10, 24, 3)).toBe(25 * HOUR);
    expect(new Date(nextCheckAfter(at(2026, 10, 24, 3))).getHours()).toBe(3);
  });

  it('takes the next valid time where 03:00 is skipped', () => {
    // Helsinki's clocks jump from 03:00 to 04:00
    process.env.TZ = 'Europe/Helsinki';
    const next = new Date(nextCheckAfter(at(2026, 3, 28, 12)));
    expect([next.getDate(), next.getHours()]).toEqual([29, 4]);
    process.env.TZ = 'Europe/Berlin';
  });

  it('rolls over months, years and leap days', () => {
    expect(nextCheckAfter(at(2026, 4, 30, 4))).toBe(at(2026, 5, 1, 3));
    expect(nextCheckAfter(at(2026, 12, 31, 4))).toBe(at(2027, 1, 1, 3));
    expect(nextCheckAfter(at(2028, 2, 28, 4))).toBe(at(2028, 2, 29, 3));
    expect(lastCheckSlotAtOrBefore(at(2027, 1, 1, 2))).toBe(at(2026, 12, 31, 3));
  });
});

describe('isCheckDue', () => {
  const now = at(2026, 6, 10, 12);
  const slot = at(2026, 6, 10, 3);
  it('is due when none ever ran or the last one was before the latest 03:00', () => {
    expect(isCheckDue(null, now)).toBe(true);
    expect(isCheckDue(slot, now)).toBe(false);
    expect(isCheckDue(slot - 1, now)).toBe(true);
    expect(isCheckDue(slot + 1, now)).toBe(false);
    expect(isCheckDue(at(2026, 6, 8, 12), now)).toBe(true);
  });
  it('is due when the stored time is in the future', () => {
    expect(isCheckDue(now + 1, now)).toBe(true);
  });
});
