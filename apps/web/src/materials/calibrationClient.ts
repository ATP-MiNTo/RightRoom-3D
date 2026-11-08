import type { CalibrationSettings } from '@rp/schema';
import type { Mm } from '@rp/units';
import { CalibrationSession, handleRequest } from '../workers/calibrationCore';
import type {
  CalibrationJob,
  CalibrationRequest,
  CalibrationResponse,
  PreviewFrame,
} from '../workers/calibrationProtocol';

export type { PreviewFrame };

export interface CalibrationEngine {
  /** Decodes the photo in the worker. Resolves to the stored photo's pixel size. */
  load(bytes: ArrayBuffer): Promise<{ width: number; height: number }>;
  /**
   * Runs the live preview. Only the newest request is worth answering: an older one that has not
   * started is dropped and resolves to null, and so does one whose answer arrives after a newer
   * request was made.
   */
  preview(settings: CalibrationSettings, realSize: { w: Mm; h: Mm }): Promise<PreviewFrame | null>;
  /** Bakes at full resolution once and encodes the albedo and (when relief is on) normal map. */
  bake(
    settings: CalibrationSettings,
    realSize: { w: Mm; h: Mm },
  ): Promise<{ albedo: Blob; normal: Blob | null }>;
  dispose(): void;
}

interface Transport {
  send(req: CalibrationRequest, transfer?: Transferable[]): void;
  onResponse: ((res: CalibrationResponse) => void) | null;
  /** The worker crashed, failed to load or sent an unreadable message. Never fires without one. */
  onFailure: ((error: Error) => void) | null;
  close(): void;
}

/** The geometry worker's pattern: a module worker, or the same code on the main thread without one. */
function createTransport(): Transport {
  let worker: Worker | null = null;
  try {
    if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('../workers/calibration.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
  } catch {
    worker = null;
  }
  const t: Transport = {
    send: () => undefined,
    onResponse: null,
    onFailure: null,
    close: () => undefined,
  };
  if (worker) {
    const w = worker;
    w.onmessage = (e: MessageEvent<CalibrationResponse>) => t.onResponse?.(e.data);
    const fail = (message: string) => {
      w.terminate();
      t.onFailure?.(new Error(message));
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      fail(e.message ? `Calibration worker failed: ${e.message}` : 'Calibration worker failed');
    };
    w.onmessageerror = () => fail('Calibration worker sent an unreadable message');
    t.send = (req) => {
      try {
        w.postMessage(req);
      } catch {
        fail('Calibration worker could not be reached');
      }
    };
    t.close = () => w.terminate();
    return t;
  }
  // No Worker: run on the main thread, one request per macrotask so input stays responsive.
  const session = new CalibrationSession();
  let closed = false;
  t.send = (req) => {
    setTimeout(() => {
      if (closed) return;
      void handleRequest(session, req).then(({ res }) => {
        if (!closed) t.onResponse?.(res);
      });
    }, 0);
  };
  t.close = () => {
    closed = true;
  };
  return t;
}

export function createCalibrationEngine(): CalibrationEngine {
  const transport = createTransport();
  let nextJob = 1;
  let loading: {
    resolve: (v: { width: number; height: number }) => void;
    reject: (e: Error) => void;
  } | null = null;
  const bakes = new Map<
    number,
    { resolve: (v: { albedo: Blob; normal: Blob | null }) => void; reject: (e: Error) => void }
  >();
  // at most one preview runs; the newest request waits for it
  let running: { jobId: number; resolve: (f: PreviewFrame | null) => void } | null = null;
  let waiting: { job: CalibrationJob; resolve: (f: PreviewFrame | null) => void } | null = null;

  const startPreview = (job: CalibrationJob, resolve: (f: PreviewFrame | null) => void) => {
    const jobId = nextJob++;
    running = { jobId, resolve };
    transport.send({ type: 'preview', jobId, ...job });
  };

  // After a worker failure every request fails at once instead of waiting for a dead worker.
  let failure: Error | null = null;
  transport.onFailure = (error) => {
    failure = error;
    loading?.reject(error);
    loading = null;
    for (const b of bakes.values()) b.reject(error);
    bakes.clear();
    waiting?.resolve(null);
    running?.resolve(null);
    waiting = null;
    running = null;
  };

  transport.onResponse = (res) => {
    switch (res.type) {
      case 'loaded':
        loading?.resolve({ width: res.width, height: res.height });
        loading = null;
        return;
      case 'preview': {
        const done = running;
        running = null;
        // an answer older than the newest request is stale
        done?.resolve(
          waiting ? null : { width: res.width, height: res.height, buffer: res.buffer },
        );
        if (waiting) {
          const next = waiting;
          waiting = null;
          startPreview(next.job, next.resolve);
        }
        return;
      }
      case 'baked':
        bakes.get(res.jobId)?.resolve({ albedo: res.albedo, normal: res.normal });
        bakes.delete(res.jobId);
        return;
      case 'error': {
        const error = new Error(res.message);
        if (res.jobId !== undefined && bakes.has(res.jobId)) {
          bakes.get(res.jobId)!.reject(error);
          bakes.delete(res.jobId);
        } else if (running && res.jobId === running.jobId) {
          const done = running;
          running = null;
          done.resolve(null);
          if (waiting) {
            const next = waiting;
            waiting = null;
            startPreview(next.job, next.resolve);
          }
        } else if (loading) {
          loading.reject(error);
          loading = null;
        }
        return;
      }
    }
  };

  return {
    load: (bytes) =>
      new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        loading = { resolve, reject };
        transport.send({ type: 'load', bytes });
      }),
    preview: (settings, realSize) =>
      new Promise((resolve) => {
        if (failure) return resolve(null);
        const job = { settings, realSize };
        if (waiting) waiting.resolve(null);
        if (running) waiting = { job, resolve };
        else startPreview(job, resolve);
      }),
    bake: (settings, realSize) =>
      new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        const jobId = nextJob++;
        bakes.set(jobId, { resolve, reject });
        transport.send({ type: 'bake', jobId, settings, realSize });
      }),
    dispose: () => {
      transport.close();
      waiting?.resolve(null);
      running?.resolve(null);
      waiting = null;
      running = null;
      for (const b of bakes.values()) b.reject(new Error('Calibration closed'));
      bakes.clear();
    },
  };
}
