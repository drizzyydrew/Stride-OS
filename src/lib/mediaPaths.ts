// ─── Media Paths ──────────────────────────────────────────────────────────────
//
// Thin expo-file-system binding over the pure logic in mediaPathsCore.ts.
// Movement records persist RELATIVE document paths (e.g.
// "movement-analyses/analysis_123.mp4") because iOS regenerates the app
// container UUID on every app update; every read resolves against the
// CURRENT document directory, and legacy absolute URIs are re-anchored.

import * as FileSystem from 'expo-file-system/legacy';
import { localAccountMediaRoot } from './localAccountSlots';

import {
  reanchorDocumentUriWithRoot,
  resolveDocumentUriWithRoot,
  toRelativeDocumentPathWithRoot,
} from './mediaPathsCore';

export { MOVEMENT_MEDIA_DIRS, isMovementDocumentPath } from './mediaPathsCore';

export function documentRoot(): string {
  return localAccountMediaRoot(FileSystem.documentDirectory ?? '');
}

export function toRelativeDocumentPath(uri: string | undefined | null): string | undefined {
  return toRelativeDocumentPathWithRoot(uri, documentRoot());
}

function inAccountMediaRoot(uri: string | undefined | null, root: string): boolean {
  if (!uri) return true;
  // Map an app-container UUID from an older install onto the current sandbox.
  // The relative account directory must still match the active slot.
  const relative = uri.split('/Documents/')[1] ?? uri;
  const accountPath = relative.startsWith('strideos-account-slots/');
  const accountRoot = root.split('/Documents/')[1] ?? '';
  if (accountPath) return !!accountRoot && relative.startsWith(accountRoot);
  if (accountRoot && uri.startsWith('file://') && uri.includes('/Documents/')) return false;
  return true;
}

export function resolveDocumentUri(pathOrUri: string | undefined | null): string | undefined {
  const root = documentRoot();
  if (!inAccountMediaRoot(pathOrUri, root)) return undefined;
  if (pathOrUri?.startsWith('strideos-account-slots/')) return `${FileSystem.documentDirectory}${pathOrUri}`;
  if (pathOrUri?.startsWith('file://') && pathOrUri.includes('/Documents/strideos-account-slots/')) {
    return reanchorDocumentUriWithRoot(pathOrUri, FileSystem.documentDirectory ?? '');
  }
  return resolveDocumentUriWithRoot(pathOrUri, root);
}

export function reanchorDocumentUri(uri: string | undefined | null): string | undefined {
  return resolveDocumentUri(uri);
}
