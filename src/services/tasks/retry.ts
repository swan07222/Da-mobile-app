// The rule for a dropped transfer, the same for sending and fetching a ZIP: wait a little longer each time, at most as many
// times in a row as there are waits. A connection that brings something starts the count again.
export const WAITS = [3, 5, 10, 20, 30, 60];
export const MAX_TRIES = WAITS.length;

/** Answers that asking again cannot change (as the website: core/upload.ts finalStatus) */
export const finalStatus = (status: number) =>
  status === 507 || status === 413 || (status >= 400 && status < 500 && status !== 408 && status !== 429);

/** No room left on the phone: the native errors say it only in their message */
export const diskFull = (e: unknown) => e instanceof Error && /ENOSPC|no space left/i.test(e.message);

/** Waits; ends early, without an error, when the transfer is stopped */
export const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>(resolve => {
    if (signal.aborted) return resolve();
    const complete = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', complete);
      resolve();
    };
    const timer = setTimeout(complete, ms);
    signal.addEventListener('abort', complete);
  });
