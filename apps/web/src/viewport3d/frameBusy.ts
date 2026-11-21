/**
 * Tells whether a rendered frame was already requested when the previous frame ended, that is,
 * whether the renderer rather than the input set the pace.
 *
 * In react-three-fiber 9 with `frameloop="demand"`, `invalidate` sets `internal.frames` to 1 (2
 * from inside a `useFrame` callback) and starts the loop if it stopped; after each render the loop
 * lowers it by one and stops once it is 0. So:
 * - `afterRender` runs as a global after-effect, once the frame has rendered and been counted down.
 *   A count still above 0 means the next frame was asked for while this one was produced.
 * - Otherwise the loop stops. A one-shot probe on the next animation frame checks the count again:
 *   a request made later in the same tick, or by a `requestAnimationFrame` loop (walk controls) or
 *   by input that arrives before the next tick, is pending by then and still counts as busy. A
 *   request that comes later (a slow drag on a fast GPU) is idle.
 * - `take`, called when the next frame starts, returns the answer and resets it.
 *
 * It allocates nothing per frame: the probe is one bound function.
 */
export function createFrameBusy(
  pendingFrames: () => number,
  nextTick: (cb: () => void) => unknown,
) {
  let busy = false;
  let probing = false;
  const probe = () => {
    probing = false;
    if (pendingFrames() > 0) busy = true;
  };
  return {
    afterRender: (): void => {
      if (pendingFrames() > 0) busy = true;
      else if (!probing) {
        probing = true;
        nextTick(probe);
      }
    },
    take: (): boolean => {
      const b = busy;
      busy = false;
      return b;
    },
  };
}
