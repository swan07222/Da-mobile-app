import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { Pending } from '../../../services/chat/messages';

export type Upload = NonNullable<Pending['upload']>;
/** Taken by the camera, chosen from the photos, or any file */
export type Source = 'camera' | 'photo' | 'file';
/** The person does not let the app use the camera */
export class CameraOff extends Error {}

/** A photo's name with the extension of what it is now (an iPhone's IMG_1.HEIC comes as a JPEG) */
const photoName = (name: string | null | undefined, mime: string, i: number) => {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : 'jpg';
  const stem = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '') || `photo-${Date.now()}${i ? `-${i + 1}` : ''}`;
  return `${stem}.${ext}`;
};

/** Photos or files from the phone, at most `room`; none when the person changed their mind */
export async function pickAttachments(source: Source, room: number): Promise<Upload[]> {
  if (source === 'file') {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: room > 1 });
    return (res.assets ?? []).map(a => ({
      uri: a.uri,
      name: a.name,
      type: a.mimeType || 'application/octet-stream',
      size: a.size || 0,
    }));
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.9,
    // iPhone photos are HEIC, which browsers (and the website's chat) cannot show: asked for as JPEG
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  };
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new CameraOff();
  const res =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: room > 1,
          selectionLimit: room,
          orderedSelection: true,
        });
  return (res.assets ?? []).map((a, i) => {
    const mime = a.mimeType && a.mimeType !== 'image/heic' && a.mimeType !== 'image/heif' ? a.mimeType : 'image/jpeg';
    return { uri: a.uri, name: photoName(a.fileName, mime, i), type: mime, size: a.fileSize || 0 };
  });
}
