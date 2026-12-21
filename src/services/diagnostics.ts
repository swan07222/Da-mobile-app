import { ApiError, appBuild, post, sessionId } from './api';
import { preference } from './database';

type Area = 'render' | 'upload' | 'download' | 'receipt';

// The server applies the same allowlist. Never send filenames, error text or task identifiers.
export function reportFailure(area: Area, error: unknown, session = sessionId()) {
  try {
    if (session !== sessionId() || preference('diagnostics') !== '1') return;
    if (area !== 'render' && preference('transferDiagnostics') !== '1') return;
    let message = 'Error';
    if (
      area === 'render' &&
      error instanceof Error &&
      ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'].includes(error.name)
    )
      message = error.name;
    if (error instanceof ApiError) {
      if (!error.status || error.status === 401) return;
      message = error.status >= 500 ? 'ServiceError' : 'TransferError';
    }
    void post('/api/v1/app/errors', { message, kind: area, where: appBuild || '' }).catch(() => {});
  } catch {
    /* Reporting must not interrupt recovery. */
  }
}
