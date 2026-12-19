// The live connection (/live/ws): the site's hints that something changed (a chat message, a notice), so screens fetch at
// once instead of polling. Signed in with the access token in the Authorization header (apps send no Origin and no cookie).
// Reconnects with growing pauses; while the app is in the background it is closed (notifications come by push instead).
import { AppState } from 'react-native';
import { accessToken, clientHeaders, refresh } from './api';
import { currentSite } from './config';

type Handler = (data: any) => void;
const handlers = new Map<string, Set<Handler>>();
const stateHandlers = new Set<(online: boolean) => void>();
let ws: WebSocket | null = null;
let wanted = false;
let tries = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let online = false;

function setOnline(v: boolean) {
  if (online === v) return;
  online = v;
  stateHandlers.forEach((f) => f(v));
}

async function connect() {
  if (!wanted || ws) return;
  if (!accessToken()) {
    try { if (!(await refresh())) return; } catch { return schedule(); }
  }
  const url = currentSite().replace(/^http/, 'ws') + '/live/ws';
  // React Native's WebSocket takes headers as a third argument
  const sock = new (WebSocket as any)(url, undefined, { headers: { ...clientHeaders, Authorization: `Bearer ${accessToken()}` } }) as WebSocket;
  ws = sock;
  sock.onopen = () => { tries = 0; setOnline(true); emit('open', {}); };
  sock.onmessage = (e) => {
    try {
      const m = JSON.parse(String(e.data));
      if (m && typeof m.event === 'string') emit(m.event, m.data || {});
    } catch { /* not ours */ }
  };
  sock.onclose = () => {
    if (ws === sock) ws = null;
    setOnline(false);
    schedule();
  };
  sock.onerror = () => { /* onclose follows */ };
}

function schedule() {
  if (!wanted || timer) return;
  const wait = Math.min(30000, 1000 * 2 ** Math.min(tries++, 5));
  timer = setTimeout(async () => {
    timer = null;
    // A refused connection is most often an expired access token: get a new one first
    try { await refresh(); } catch { /* offline: try again later */ }
    connect();
  }, wait);
}

function emit(event: string, data: any) {
  handlers.get(event)?.forEach((h) => { try { h(data); } catch { /* one screen's error is not the socket's */ } });
}

export function on(event: string, h: Handler) {
  if (!handlers.has(event)) handlers.set(event, new Set());
  handlers.get(event)!.add(h);
  return () => { handlers.get(event)?.delete(h); };
}
export function onState(f: (online: boolean) => void) { stateHandlers.add(f); return () => { stateHandlers.delete(f); }; }
export const isOnline = () => online;

export function start() {
  wanted = true;
  connect();
}
export function stop() {
  wanted = false;
  if (timer) clearTimeout(timer);
  timer = null;
  ws?.close();
  ws = null;
}

AppState.addEventListener('change', (s) => {
  if (s === 'active' && wanted && !ws) { tries = 0; connect(); }
  if (s === 'background' && ws) { ws.close(); ws = null; }
});
