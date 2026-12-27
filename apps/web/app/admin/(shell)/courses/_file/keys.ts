import { newId } from '../../../../_ui/new-id';

export interface FileKeys {
  /** The same for a file that is chosen again, as after an answer that was lost. */
  of: (file: File) => string;
  /** Its course is there, or gone again: the next time this file is sent, it makes another. */
  forget: (file: File) => void;
}

const nameOf = ({ name, size, lastModified }: File): string =>
  JSON.stringify([name, size, lastModified]);

/** What the LMS knows each try by, so that sending one again never makes a second course. */
export function fileKeys(): FileKeys {
  const keys = new Map<string, string>();
  return {
    of: (file) => {
      const key = keys.get(nameOf(file)) ?? newId();
      keys.set(nameOf(file), key);
      return key;
    },
    forget: (file) => {
      keys.delete(nameOf(file));
    },
  };
}
