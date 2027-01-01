import { type PackageLaunch } from '../package/manifest.js';
import { refuse } from '../package/problems.js';
import { isH5pVersion } from '../runtime/replay.js';

/** An H5P file that nothing here could play is refused, and not kept for later. */
export function checkH5pPlays({ settings }: PackageLaunch, playsH5p = false): void {
  if (!playsH5p && isH5pVersion(settings.scormVersion)) {
    refuse('h5p_not_set_up', 'H5P content is not set up on this server');
  }
}
