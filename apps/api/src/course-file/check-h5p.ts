import { isH5pVersion } from '../scorm/runtime/replay.js';
import { type CheckedPackage } from './check-packages.js';
import { type TakenHere } from './check-videos.js';
import { refusedFile } from './refused.js';

const isH5p = ({ played }: CheckedPackage): boolean =>
  played.some((row) => row.kind === 'scorm' && isH5pVersion(row.scormVersion));

/** As with an upload of its own: what nothing here could play is not taken. */
export function checkH5p(packages: readonly CheckedPackage[], { playsH5p }: TakenHere): void {
  const found = playsH5p ? undefined : packages.find(isH5p);
  if (found) {
    const text = `The lesson "${found.title}" is H5P content, which is not set up on this server`;
    throw refusedFile(text, 'h5p_not_set_up');
  }
}
