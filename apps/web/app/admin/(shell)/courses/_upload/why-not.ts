import type { VideoUpload } from '@open-lms/contracts';
import { problemWith } from './look';
import { canBeFileOf } from './same-file';
import { fileProblemText, refusalText } from './upload-copy';

/** Why a file cannot be sent, in words, or null. `only`: the upload it has to be the file of. */
export async function whyNot(file: File, only?: VideoUpload): Promise<string | null> {
  const wrong = await problemWith(file);
  if (wrong) {
    return fileProblemText(wrong);
  }
  return only && !(await canBeFileOf(file, only)) ? refusalText('other_file') : null;
}
