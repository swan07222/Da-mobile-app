// Messages the connection lost are sent again by themselves: when the site can be reached again, when the live connection opens,
// and after a growing pause when the site itself failed or asked for one (too many messages in a minute). Each keeps its cid,
// so one that did arrive is not saved twice. What the site refused, and what was written longer ago than MAX_AGE_MS, waits for
// a tap.
import { checkSession, sessionId } from '../api';
import * as live from '../live';
import { connected, observeConnection } from '../online';
import { lostMessages, outbox, watchOutbox } from './outbox';

const MAX_AGE_MS = 24 * 3600_000;
const PAUSES = [15_000, 30_000, 60_000, 300_000];

/** For as long as an account is signed in, whichever screen is open */
export function watchResend() {
  const session = sessionId();
  let stopped = false;
  let running = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lost = () => lostMessages(Date.now() - MAX_AGE_MS);

  function later() {
    // Several that fail together wait for one pause, not for a longer one each
    if (stopped || running || timer) return;
    // Without a connection, the connection coming back is what starts it
    if (connected()) timer = setTimeout(run, PAUSES[Math.min(tries++, PAUSES.length - 1)]);
  }
  /** Sends what is waiting, one after the other. The site asks for a pause: the rest waits for it too */
  async function sendAll() {
    for (const { id, items } of lost()) {
      const box = outbox(id);
      for (const item of items) {
        checkSession(session);
        if (stopped || !connected()) return;
        try {
          await box.send(item);
          tries = 0;
        } catch (e) {
          if ((e as { status?: number } | null)?.status === 429) return;
        }
      }
    }
  }
  async function run() {
    clearTimeout(timer);
    timer = undefined;
    if (stopped || running) return;
    running = true;
    try {
      await sendAll();
    } catch {
      return; // signed out
    } finally {
      running = false;
    }
    if (lost().length) later();
  }
  const offs = [
    observeConnection(on => on && void run()),
    live.on('open', () => void run()),
    watchOutbox(e => {
      if (e.item?.failed && !e.item.refused) later();
    }),
  ];
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    for (const off of offs) off();
  };
}
