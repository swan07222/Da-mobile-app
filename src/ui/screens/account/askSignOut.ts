import { fill, t, w } from '../../../services/i18n';
import { unsaved } from '../../../services/unsaved';
import { confirm } from '../../components';

/** Asks before signing out, naming what only this phone has. onlyIfLost: with nothing to lose, signs out at once */
export function askSignOut(signOut: () => void, onlyIfLost = false) {
  const { uploads, messages, drafts } = unsaved();
  const lost = [
    uploads && fill(t.lostUploads, { n: uploads }),
    messages && fill(t.lostMessages, { n: messages }),
    drafts && fill(t.lostDrafts, { n: drafts }),
  ].filter(Boolean);
  if (!lost.length && onlyIfLost) return signOut();
  confirm(t.signOutAsk, lost.length ? [t.signOutLoses, ...lost.map(x => '• ' + x)].join('\n') : '', {
    text: w('ui.Shell.signOut'),
    destructive: true,
    onPress: signOut,
  });
}
