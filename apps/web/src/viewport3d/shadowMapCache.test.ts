import { describe, expect, it } from 'vitest';
import { attachShadowCache, markShadowsDirty, shadowsDirty } from './shadowMapCache';

describe('shadow cache', () => {
  it('redraws shadow maps only when marked, from attach until detach', () => {
    const shadowMap = { autoUpdate: true, needsUpdate: false };
    const detach = attachShadowCache(shadowMap);
    // the first frame draws the maps
    expect(shadowMap).toEqual({ autoUpdate: false, needsUpdate: true });
    // the renderer clears the flag after drawing them
    shadowMap.needsUpdate = false;
    expect(shadowsDirty()).toBe(false);
    markShadowsDirty();
    expect(shadowMap.needsUpdate).toBe(true);
    detach();
    expect(shadowMap.autoUpdate).toBe(true);
    shadowMap.needsUpdate = false;
    markShadowsDirty();
    expect(shadowMap.needsUpdate).toBe(false);
    expect(shadowsDirty()).toBe(false);
  });
});
