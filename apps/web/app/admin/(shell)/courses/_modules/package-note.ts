import { EDITOR_COPY as E } from './editor-copy';

/** What an upload does besides going in. It never waits for "Save changes". */
export function packageNote(isReady: boolean, isLive: boolean): string | null {
  if (!isReady) {
    return E[isLive ? 'packageSavesLive' : 'packageSaves'];
  }
  return isLive ? E.uploadLive : null;
}
