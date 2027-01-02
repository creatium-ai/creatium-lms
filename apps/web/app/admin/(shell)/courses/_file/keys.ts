import { newId } from '../../../../_ui/new-id';

export interface FileKeys {
  /** The same for a file that is chosen again, as after an answer that was lost. */
  of: (file: File) => Promise<string>;
  /** Its course is there, or gone again: the next time its file is sent, it makes another. */
  forget: (key: string) => void;
}

interface Try {
  file: File;
  key: string;
}

const PIECE = 1024 * 1024;
const nameOf = ({ name, size, lastModified }: File): string =>
  JSON.stringify([name, size, lastModified]);
const pieceOf = async (file: File, at: number): Promise<Uint8Array> =>
  new Uint8Array(await file.slice(at, at + PIECE).arrayBuffer());

async function sameBytes(one: File, other: File, signal?: AbortSignal): Promise<boolean> {
  for (let at = 0; at < one.size; at += PIECE) {
    signal?.throwIfAborted();
    const [here, there] = await Promise.all([pieceOf(one, at), pieceOf(other, at)]);
    if (here.length !== there.length || here.some((byte, index) => byte !== there[index])) {
      return false;
    }
  }
  return true;
}

/** Copies from two folders can have one name, size and time, so what is in them decides. */
export async function sameUploadFile(
  one: File,
  other: File,
  signal?: AbortSignal,
): Promise<boolean> {
  return one === other || (nameOf(one) === nameOf(other) && (await sameBytes(one, other, signal)));
}

/** What the LMS knows each try by, so that sending one again never makes a second course. */
export function fileKeys(): FileKeys {
  let tries: Try[] = [];
  return {
    of: async (file) => {
      for (const sent of tries) {
        if (await sameUploadFile(sent.file, file).catch(() => false)) {
          return sent.key;
        }
      }
      const key = newId();
      tries.push({ file, key });
      return key;
    },
    forget: (key) => {
      tries = tries.filter((sent) => sent.key !== key);
    },
  };
}
