import { CalibrationSession, handleRequest } from './calibrationCore';
import type { CalibrationRequest } from './calibrationProtocol';

const session = new CalibrationSession();

self.onmessage = (e: MessageEvent<CalibrationRequest>) => {
  void handleRequest(session, e.data).then(({ res, transfer }) =>
    (self as unknown as Worker).postMessage(res, transfer),
  );
};
