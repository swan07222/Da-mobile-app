import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { Pending } from '../../../services/chat/messages';

/** A photo's name with the extension of what it is now (an iPhone's IMG_1.HEIC comes as a JPEG) */
const photoName = (name: string | null | undefined, mime: string) => {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : 'jpg';
  const stem = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '') || `photo-${Date.now()}`;
  return `${stem}.${ext}`;
};

/** A photo or file from the phone; null when the person changed their mind */
export async function pickAttachment(kind: 'photo' | 'file'): Promise<NonNullable<Pending['upload']> | null> {
  if (kind === 'file') {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    const a = res.canceled ? null : res.assets[0];
    return a && { uri: a.uri, name: a.name, type: a.mimeType || 'application/octet-stream', size: a.size || 0 };
  }
  // iPhone photos are HEIC, which browsers (and the website's chat) cannot show: asked for as JPEG
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  const a = res.canceled ? null : res.assets[0];
  if (!a) return null;
  const mime = a.mimeType && a.mimeType !== 'image/heic' && a.mimeType !== 'image/heif' ? a.mimeType : 'image/jpeg';
  return { uri: a.uri, name: photoName(a.fileName, mime), type: mime, size: a.fileSize || 0 };
}
