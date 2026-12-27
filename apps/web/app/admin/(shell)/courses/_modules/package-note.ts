import { PACKAGE_COPY } from '../_package/package-copy';
import { EDITOR_COPY as E } from './editor-copy';

/** What a package does besides going in. It never waits for "Save changes". */
export function packageNote(isReady: boolean, isLive: boolean): string | null {
  if (!isReady) {
    return E[isLive ? 'packageSavesLive' : 'packageSaves'];
  }
  return isLive ? PACKAGE_COPY.published : null;
}
