import { handleShadowIndexRequest } from './shadowIndexCore';
import type { ShadowIndexRequest } from './shadowIndexProtocol';

self.onmessage = (e: MessageEvent<ShadowIndexRequest>) => {
  void handleShadowIndexRequest(e.data).then(({ res, transfer }) =>
    (self as unknown as Worker).postMessage(res, transfer),
  );
};
