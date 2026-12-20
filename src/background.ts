import { AppRegistry, AppState, DeviceEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { lang } from './i18n';

const native = Platform.OS === 'android' ? NativeModules.Model3DTransfer : undefined;
type Lease = { progress: (percent: number) => void; finish: (recoverable?: boolean) => void };
let active: { ticket: string; cancel: () => void; running: Promise<void> } | undefined;
let asked = false;

// This runs in the same RN instance as the initiating screen. No second upload is created.
if (native) {
  AppRegistry.registerHeadlessTask('Model3DTransfer', () => async ({ ticket }) => {
    if (active && active.ticket === ticket) await active.running;
  });
  DeviceEventEmitter.addListener('Model3DTransferStop', (ticket: string) => {
    if (active?.ticket === ticket) active.cancel();
  });
}

export function clearRecoveryNotice() {
  native?.clear();
}

export function stopTransfers() {
  active?.cancel();
  clearRecoveryNotice();
}

export async function beginTransfer(ctrl: AbortController, upload: boolean, recoverable = true): Promise<Lease> {
  if (!native) return { progress() {}, finish() {} };
  if (active) throw new Error(lang === 'zh' ? '已有传输正在进行' : 'A transfer is already running');
  const ticket = randomUUID();
  let release!: () => void;
  const running = new Promise<void>(resolve => { release = resolve; });
  const cancel = () => ctrl.abort();
  active = { ticket, cancel, running };
  let last = -1;
  const finish = (remind = false) => {
    if (active?.ticket !== ticket) return;
    active = undefined;
    release();
    native.end(ticket, remind && recoverable && !ctrl.signal.aborted);
  };
  try {
    if (!asked && Number(Platform.Version) >= 33) {
      asked = true;
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (!await PermissionsAndroid.check(permission)) await PermissionsAndroid.request(permission);
    }
    if (ctrl.signal.aborted) throw new Error('Cancelled');
    await native.begin(ticket, upload, lang === 'zh', recoverable);
    if (ctrl.signal.aborted) throw new Error('Cancelled');
    return {
      progress(value) {
        if (active?.ticket !== ticket || !Number.isFinite(value)) return;
        const pct = Math.max(0, Math.min(100, Math.floor(value)));
        if (pct !== last) { last = pct; native.progress(ticket, pct); }
      },
      finish,
    };
  } catch (error) {
    finish();
    throw error;
  }
}

// Never display a share sheet over another application or after leaving the screen.
export function waitForForeground(signal: AbortSignal) {
  if (signal.aborted || AppState.currentState === 'active') return Promise.resolve(!signal.aborted);
  return new Promise<boolean>(resolve => {
    const done = () => {
      sub.remove();
      signal.removeEventListener('abort', done);
      resolve(!signal.aborted);
    };
    const sub = AppState.addEventListener('change', state => { if (state === 'active') done(); });
    signal.addEventListener('abort', done);
  });
}
