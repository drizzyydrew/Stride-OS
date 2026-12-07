import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { localAccountMediaRoot } from './localAccountSlots';

const MAX_PROFILE_PHOTO_BYTES = 20 * 1024 * 1024;

export class ProfilePhotoSizeError extends Error {}

export function prepareProfilePhoto(uri: string): string {
  if (Platform.OS === 'web') return uri;
  const source = new File(uri);
  if ((source.size ?? 0) > MAX_PROFILE_PHOTO_BYTES) {
    throw new ProfilePhotoSizeError('Choose an image under 20 MB.');
  }
  const directory = new Directory(localAccountMediaRoot(Paths.document.uri), 'profile-photos');
  directory.create({ idempotent: true, intermediates: true });
  const name = 'avatar-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + source.extension;
  const destination = new File(directory, name);
  source.copy(destination);
  return destination.uri;
}
