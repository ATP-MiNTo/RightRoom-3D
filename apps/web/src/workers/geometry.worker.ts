import { buildScene, transferablesOf } from './geometryCore';
import type { BuildRequest } from './geometryProtocol';

self.onmessage = (e: MessageEvent<BuildRequest>) => {
  const res = buildScene(e.data);
  (self as unknown as Worker).postMessage(res, transferablesOf(res));
};
