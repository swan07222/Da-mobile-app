// The live connection (/live/ws): the site's hints that something changed (a chat message, a notice), so screens fetch at
// once instead of polling. Signed in with the access token in the Authorization header (apps send no Origin and no cookie).
// Reconnects with growing pauses; while the app is in the background it is closed (notifications come by push instead).
import { AppState } from 'react-native';
import { accessToken, accessValid, clientHeaders, refresh } from './api';
import { currentSite } from './config';
import { changed } from './online';

type LiveData = Record<string, unknown>;
type Handler = (data: LiveData) => void;
const handlers = new Map<string, Set<Handler>>();
const stateHandlers = new Set<(online: boolean) => void>();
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

function setOnline(v: boolean) {
  if (online === v) return;
  online = v;
  if (!online) changed();
  stateHandlers.forEach(f => {
    f(v);
  });
}

function suspend() {
  lifecycle++;
  connecting = false;
  if (timer) clearTimeout(timer);
  timer = null;
  const previous = ws;
  ws = null;
  previous?.close();
  setOnline(false);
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
    sock.onopen = () => {
      if (ws !== sock) return;
      opened = true;
      renewed = false;
      tries = 0;
      setOnline(true);
      emit('open', {});
    };
    sock.onmessage = e => {
      if (ws !== sock) return;
      try {
        const m = JSON.parse(String(e.data));
        if (typeof m?.event !== 'string') return;
        const data = m.data || {};
        // Typing signals carry no persistent change. Keep them off the list and badge listeners.
        const typing =
          m.event === 'chat' &&
          typeof data.typing === 'boolean' &&
          Object.keys(data).every(k => k === 'id' || k === 'typing');
        emit(typing ? 'chat.typing' : m.event, data);
      } catch {
        /* not ours */
      }
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      setOnline(false);
      schedule(!opened);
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
export function onState(f: (online: boolean) => void) {
  stateHandlers.add(f);
  return () => {
    stateHandlers.delete(f);
  };
}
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
