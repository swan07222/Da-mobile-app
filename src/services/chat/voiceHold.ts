import type { AudioRecorder } from 'expo-audio';

export type HoldState = { ms: number; cancelling: boolean; ready: boolean };
type Permission = () => Promise<{ granted: boolean; canAskAgain?: boolean }>;

// Asking Android for permission can take focus and terminate the touch, even
// when access was granted previously. A real dialog consumes that first press.
export async function microphonePermission(check: Permission, ask: Permission) {
  if ((await check()).granted) return true;
  const answer = await ask();
  if (answer.granted) return 'prompted';
  // Refused for good: the phone does not ask again, only its settings can change it
  return answer.canAskAgain === false ? 'blocked' : false;
}

type Failure = 'denied' | 'blocked' | 'short' | 'failed';
type Callbacks = {
  permission: () => Promise<boolean | 'prompted' | 'blocked'>;
  prompted: () => void;
  audioMode: (enabled: boolean) => Promise<void>;
  display: (state: HoldState | null) => void;
  error: (reason: Failure) => void;
  discard: (uri: string) => void;
};
type Send = (uri: string, ms: number) => void;
const MAX_MS = 5 * 60000;
const CANCEL_DISTANCE = 60;

// One hold owns the recorder through permission, preparation and stop. Releasing
// during startup must never start a recording after the finger has lifted.
export function voiceHold(rec: AudioRecorder, ui: Callbacks) {
  let current: { startY: number; cancelled: boolean; released: boolean; early: boolean; end: () => void } | null = null;
  let state: HoldState = { ready: false, cancelling: false, ms: 0 };

  function move(y: number) {
    if (!current || current.released) return;
    const cancelling = current.startY - y >= CANCEL_DISTANCE;
    if (cancelling !== state.cancelling) {
      state = { ...state, cancelling };
      ui.display(state);
    }
  }

  function release(y?: number) {
    if (!current || current.released) return;
    if (y !== undefined) move(y);
    current.released = true;
    // A tap, or a lift before the microphone started, discards the hold but still says to hold longer.
    current.early = !state.ready && !state.cancelling;
    current.cancelled = state.cancelling || !state.ready;
    current.end();
  }

  function cancel() {
    if (!current) return;
    current.cancelled = true;
    current.released = true;
    current.end();
  }

  async function press(y: number, send: Send) {
    if (current) return;
    let end!: () => void;
    const lifted = new Promise<void>(resolve => {
      end = resolve;
    });
    const hold = { startY: y, cancelled: false, released: false, early: false, end };
    current = hold;
    state = { ready: false, cancelling: false, ms: 0 };
    ui.display(state);
    let mode = false;
    let prepared = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let uri: string | null = null;
    let duration = 0;
    let failure: Failure | undefined;
    let prompted = false;
    try {
      const permission = await ui.permission();
      if (permission === 'prompted') {
        prompted = true;
        ui.prompted();
        return;
      }
      if (!permission || permission === 'blocked') {
        failure = permission || 'denied';
        return;
      }
      if (hold.released) return;
      mode = true;
      await ui.audioMode(true);
      if (hold.released) return;
      await rec.prepareToRecordAsync();
      prepared = true;
      uri = rec.uri;
      if (hold.released) return;
      rec.record();
      state = { ...state, ready: true };
      ui.display(state);
      timer = setInterval(() => {
        if (hold.released) return;
        try {
          const status = rec.getStatus();
          if (!status.isRecording) return cancel();
          if (status.durationMillis >= MAX_MS) return release();
          state = { ...state, ms: status.durationMillis };
          ui.display(state);
        } catch {
          cancel();
        }
      }, 200);
      await lifted;
      // Read the native duration at release instead of the last displayed tick.
      const status = rec.getStatus();
      duration = Math.min(Math.round(status.durationMillis), MAX_MS);
      if (!status.isRecording || !Number.isFinite(duration)) failure = 'failed';
      else if (duration < 800) failure = 'short';
    } catch {
      failure = 'failed';
    } finally {
      clearInterval(timer);
      if (prepared) {
        try {
          await rec.stop();
          uri = rec.uri || uri;
          if (!uri) failure = 'failed';
        } catch {
          failure ??= 'failed';
        }
      }
      if (mode) await ui.audioMode(false).catch(() => {});
      current = null;
      ui.display(null);
      if (hold.cancelled || failure) {
        if (uri) ui.discard(uri);
        // The phone's own question ends the touch: a refusal is said all the same, or nothing would explain the silence
        const refused = failure === 'denied' || failure === 'blocked';
        const said = refused || !hold.cancelled ? failure : undefined;
        const reason = hold.early && !prompted ? (failure ?? 'short') : said;
        if (reason) ui.error(reason);
      } else if (uri) send(uri, duration);
    }
  }

  return { press, move, release, cancel };
}
