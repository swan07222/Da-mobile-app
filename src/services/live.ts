// The live connection (/live/ws): the site's hints that something changed (a chat message, a notice), so screens fetch at
// once instead of polling. Signed in with the access token in the Authorization header (apps send no Origin and no cookie).
// Reconnects with growing pauses; while the app is in the background it is closed (notifications come by push instead).
import { AppState } from 'react-native';
import { accessToken, accessValid, clientHeaders, refresh } from './api';
import { currentSite } from './config';
import { createListeners } from './listeners';
import { changed } from './online';

type LiveData = Record<string, unknown>;
type Handler = (data: LiveData) => void;
const handlers = new Map<string, Set<Handler>>();
const states = createListeners<[online: boolean]>();
let ws: WebSocket | null = null;
let wanted = false;
let foreground = AppState.currentState === 'active' || AppState.currentState == null;
let lifecycle = 0;
let connecting = false;
let tries = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let online = false;
// The site may refuse a token that still looks valid: after a refused connection one renewal is tried, then again after the next
// connection that opened. A connection that merely dropped needs none.
let renewed = false;
// A connection can die without a word (the phone changed networks, a router forgot it): it then looks open and nothing arrives.
// The site answers every numbered message, also of a kind it does not know, so silence after one means it is gone.
const BEAT_MS = 20_000;
let beat: ReturnType<typeof setInterval> | undefined;

function setOnline(v: boolean) {
  if (online === v) return;
  online = v;
  if (!online) changed();
  states.tell(v);
}

function suspend() {
  lifecycle++;
  connecting = false;
  if (timer) clearTimeout(timer);
  timer = null;
  clearInterval(beat);
  const previous = ws;
  ws = null;
  previous?.close();
  setOnline(false);
}

/** Asks for a sign of life now and every BEAT_MS; gone() when one stays out. Returns what to call for everything that arrives */
function watchPulse(sock: WebSocket, gone: () => void) {
  let heard = false;
  // Until the site has answered once on this connection, silence says nothing: it may be one that does not answer
  let answers = false;
  const ask = () => {
    heard = false;
    sock.send(JSON.stringify({ type: 'ping', ref: 1 }));
  };
  ask();
  clearInterval(beat);
  beat = setInterval(() => {
    if (answers && !heard) gone();
    else ask();
  }, BEAT_MS);
  return (event: unknown) => {
    heard = true;
    if (event === 'reply') answers = true;
  };
}

async function connect(renew = false) {
  if (!wanted || !foreground || ws || connecting) return;
  const run = lifecycle;
  connecting = true;
  try {
    if ((renew || !accessValid()) && !(await refresh())) {
      if (run === lifecycle) schedule();
      return;
    }
    if (run !== lifecycle) return;
    const url = currentSite().replace(/^http/, 'ws') + '/live/ws';
    // React Native adds a third options argument to the browser constructor.
    const NativeSocket = WebSocket as unknown as new (
      url: string,
      protocols: undefined,
      options: { headers: Record<string, string> },
    ) => WebSocket;
    const sock = new NativeSocket(url, undefined, {
      headers: { ...clientHeaders, Authorization: `Bearer ${accessToken()}` },
    });
    ws = sock;
    let opened = false;
    let pulse: ((event: unknown) => void) | undefined;
    const lost = () => {
      clearInterval(beat);
      ws = null;
      setOnline(false);
      schedule(!opened);
    };
    sock.onopen = () => {
      if (ws !== sock) return;
      opened = true;
      renewed = false;
      tries = 0;
      setOnline(true);
      pulse = watchPulse(sock, () => {
        lost();
        sock.close();
      });
      emit('open', {});
    };
    sock.onmessage = e => {
      if (ws !== sock) return;
      try {
        const m = JSON.parse(String(e.data));
        pulse?.(m?.event);
        if (typeof m?.event !== 'string' || m.event === 'reply') return;
        const data = m.data || {};
        // Typing signals carry no persistent change. Keep them off the list and badge listeners.
        const typing =
          m.event === 'chat' &&
          typeof data.typing === 'boolean' &&
          Object.keys(data).every(k => k === 'id' || k === 'typing');
        // A read that began before this may miss it: the ones asked for now must not share its answer
        if (!typing) changed();
        emit(typing ? 'chat.typing' : m.event, data);
      } catch {
        /* not ours */
      }
    };
    sock.onclose = () => {
      if (ws === sock) lost();
    };
    sock.onerror = () => {
      /* onclose follows */
    };
  } catch {
    if (run === lifecycle) schedule();
  } finally {
    if (run === lifecycle) connecting = false;
  }
}

function schedule(refused = false) {
  if (!wanted || !foreground || timer) return;
  const renew = refused && !renewed;
  if (renew) renewed = true;
  const wait = Math.min(30000, 1000 * 2 ** Math.min(tries++, 5));
  timer = setTimeout(() => {
    timer = null;
    connect(renew);
  }, wait);
}

function emit(event: string, data: LiveData) {
  handlers.get(event)?.forEach(h => {
    try {
      h(data);
    } catch {
      /* one screen's error is not the socket's */
    }
  });
}

/** A step was taken here ('step'). The site announces what changes about shots and what others did; one's own steps it does not */
export const stepped = () => emit('step', {});

export function on(event: string, h: Handler) {
  const listeners = handlers.get(event) ?? new Set<Handler>();
  handlers.set(event, listeners);
  listeners.add(h);
  return () => {
    listeners.delete(h);
    if (!listeners.size && handlers.get(event) === listeners) handlers.delete(event);
  };
}

/** A shot changed: taken, handed in, reviewed. (An upload that moves on is 'work' too, several times a minute in a busy group) */
export const onShots = (h: () => void) =>
  on('work', data => {
    if (!data.uploads) h();
  });

// Usually foregrounding also opens the socket. Fall back to HTTP if the socket is slow or unavailable.
export function onResync(refresh: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sub = AppState.addEventListener('change', state => {
    clearTimeout(timer);
    if (state === 'active') timer = setTimeout(refresh, 500);
  });
  const off = on('open', () => {
    clearTimeout(timer);
    refresh();
  });
  return () => {
    clearTimeout(timer);
    sub.remove();
    off();
  };
}
export const onState = states.watch;
export const isOnline = () => online;

export function start() {
  wanted = true;
  connect();
}
export function stop() {
  wanted = false;
  suspend();
}

AppState.addEventListener('change', s => {
  foreground = s === 'active';
  if (!foreground) suspend();
  else if (wanted) {
    tries = 0;
    connect();
  }
});
