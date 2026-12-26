import { pageLmsHeaders } from '../../../../_lms/page-lms';

export interface FileToPut {
  url: string;
  type: string;
  bytes: Blob;
  /** Left out for a file that takes the place its address names. */
  method?: 'PUT' | 'POST';
}

export type PutEnd =
  | { kind: 'answered'; good: boolean; status: number; json: unknown }
  /** No answer came, or the sending was stopped. */
  | { kind: 'lost' }
  | { kind: 'file_unreadable' };

/** Whether the file can still be read: it may have been moved, changed or on a drive now gone. */
async function stillReadable(bytes: Blob): Promise<boolean> {
  try {
    await bytes.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Sends a file or a part of one. `onSent` hears how many of its bytes have left so far, which is
 * why this is XMLHttpRequest and not `fetch`: that cannot say.
 */
export function putFile(
  { url, type, bytes, method = 'PUT' }: FileToPut,
  onSent: (bytes: number) => void,
  signal: AbortSignal,
): Promise<PutEnd> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const lost = async () =>
      resolve({ kind: (await stillReadable(bytes)) ? 'lost' : 'file_unreadable' });
    request.open(method, url);
    request.setRequestHeader('content-type', type);
    for (const [name, value] of Object.entries(pageLmsHeaders())) {
      request.setRequestHeader(name, value);
    }
    request.upload.addEventListener('progress', (event) => onSent(event.loaded));
    request.addEventListener('load', () => {
      const { status, responseText } = request;
      const good = status >= 200 && status < 300;
      resolve({ kind: 'answered', good, status, json: parsed(responseText) });
    });
    request.addEventListener('error', () => void lost());
    request.addEventListener('abort', () => resolve({ kind: 'lost' }));
    signal.addEventListener('abort', () => request.abort(), { once: true });
    if (signal.aborted) {
      resolve({ kind: 'lost' });
      return;
    }
    request.send(bytes);
  });
}
