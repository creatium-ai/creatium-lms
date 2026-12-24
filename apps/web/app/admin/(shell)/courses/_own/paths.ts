import { LIBRARY_PATH } from '../_library/library-state';
import type { FileKind } from './copy';

/** The page that names what an uploaded file becomes, before the file itself. */
export const newFilePath = (kind: FileKind): string => `${LIBRARY_PATH}/${kind}`;
