import type { File } from 'expo-file-system';
import { Alert, Platform } from 'react-native';
import { share } from '../../services/files';
import { fmtBytes } from '../../services/format';
import { t, w } from '../../services/i18n';
import { go } from '../../services/notify';
import { canSave, saveToDownloads } from '../../services/platform/downloads';
import { type MenuItem, menu } from './Menu';
import { toast } from './toast';

const VIDEO = /\.(mp4|m4v|mov|webm|mkv|3gp)$/i;
export const isVideo = (name: string) => VIDEO.test(name);

/** What to do with a file that is on the phone now: look at it, keep it in Downloads, or hand it to another app */
export async function offerFile(file: File, name: string) {
  const failed = () => Alert.alert(t.error);
  const items: MenuItem[] = [];
  if (isVideo(name))
    items.push({
      text: w('common.play'),
      onPress: () => go({ name: 'Video', params: { uri: file.uri, title: name } }),
    });
  else if (await file.canPreview().catch(() => false))
    items.push({ text: t.open, onPress: () => void file.preview({ title: name }).catch(failed) });
  if (canSave)
    items.push({
      text: t.saveFile,
      onPress: () =>
        void saveToDownloads(file.uri, name, file.type || 'application/octet-stream').then(
          () => toast(t.savedFile),
          () => Alert.alert(t.storageError),
        ),
    });
  const send = () => void share(file, name).catch(failed);
  items.push({ text: Platform.OS === 'ios' ? t.openZip : t.shareFile, onPress: send });
  // nothing to choose from (an iPhone and a file it cannot show): the share sheet itself
  if (items.length === 1) send();
  else menu(name, fmtBytes(file.size), items, t.cancel);
}
