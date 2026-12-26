import { createHash } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import { PeleError, render } from 'pele';

parentPort.on('message', (source) => {
  try {
    // Several SVGs may be inlined in one page: ids derived from the source keep them apart, and
    // keep the output the same from one request to the next.
    const idPrefix = `p${createHash('sha256').update(source).digest('hex').slice(0, 10)}-`;
    const { svg } = render(source, { ...workerData, idPrefix, responsive: false });
    parentPort.postMessage({ svg });
  } catch (error) {
    parentPort.postMessage({
      error: {
        name: error.name,
        message: error.message,
        // Anything but a PeleError is a bug, not a problem with the diagram.
        diagram: error instanceof PeleError,
        // Pele reports 0 when it has no position.
        ...(error.line > 0 && { line: error.line }),
        ...(error.column > 0 && { column: error.column }),
        ...(!(error instanceof PeleError) && { stacktrace: error.stack }),
      },
    });
  }
});
