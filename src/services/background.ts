// Keeps files moving while the phone is locked or another app is in front. Android ends an app in the background unless it
// has a service with a notice (plugins/TransferService.kt): one for all transfers, from the first to the last, whose notice
// shows the one that began first. The jobs themselves: services/jobs.ts.
import { randomUUID } from 'expo-crypto';
import { AppRegistry, AppState, DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { lang } from './i18n';
import { allowNotifications } from './platform/notifications';

const native = Platform.OS === 'android' ? NativeModules.Model3DTransfer : undefined;
export type Lease = { progress: (percent: number) => void; finish: (recoverable?: boolean) => void };
type Held = { cancel: () => void; upload: boolean; pct: number };
type Service = { ticket: string; held: Set<Held>; remind: boolean; running: Promise<void>; release: () => void };
let active: Service | undefined;
let asked = false;

const cancelAll = (service: Service | undefined) => {
  for (const held of [...(service?.held ?? [])]) held.cancel();
};

// This runs in the same RN instance as the app. No second upload is created.
if (native) {
  AppRegistry.registerHeadlessTask('Model3DTransfer', () => async ({ ticket }) => {
    if (active && active.ticket === ticket) await active.running;
  });
  DeviceEventEmitter.addListener('Model3DTransferStop', (ticket: string) => {
    if (active?.ticket === ticket) cancelAll(active);
  });
}

export function clearRecoveryNotice() {
  native?.clear();
}

export function stopTransfers() {
  cancelAll(active);
  clearRecoveryNotice();
}

function open(): Service {
  let release!: () => void;
  const running = new Promise<void>(resolve => {
    release = resolve;
  });
  return { ticket: randomUUID(), held: new Set(), remind: false, running, release };
}
/** The notice follows the transfer that began first */
function show(service: Service) {
  const [first] = service.held;
  if (first && first.pct >= 0) native.progress(service.ticket, first.pct, first.upload);
}

/** recoverable: when the phone ends it all the same, a notice says that it is waiting in the profile (tasks/transfers.ts) */
export async function beginTransfer(ctrl: AbortController, upload: boolean, recoverable = true): Promise<Lease> {
  if (!native) return { progress() {}, finish() {} };
  active ??= open();
  const service = active;
  const held: Held = { cancel: () => ctrl.abort(), upload, pct: -1 };
  service.held.add(held);
  const finish = (remind = false) => {
    if (!service.held.delete(held)) return;
    if (remind && recoverable && !ctrl.signal.aborted) service.remind = true;
    if (service.held.size) return show(service);
    if (active === service) active = undefined;
    service.release();
    native.end(service.ticket, service.remind);
  };
  try {
    if (!asked && Number(Platform.Version) >= 33) {
      asked = true;
      await allowNotifications();
    }
    if (ctrl.signal.aborted) throw new Error('Cancelled');
    await native.begin(service.ticket, upload, lang === 'zh', recoverable);
    if (ctrl.signal.aborted) throw new Error('Cancelled');
    show(service);
    return {
      progress(value) {
        if (!service.held.has(held) || !Number.isFinite(value)) return;
        const pct = Math.max(0, Math.min(100, Math.floor(value)));
        if (pct === held.pct) return;
        held.pct = pct;
        if (service.held.values().next().value === held) show(service);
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
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') done();
    });
    signal.addEventListener('abort', done);
  });
}
