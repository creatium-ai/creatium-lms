export { installAddon, type NewAddon, type AddonRefusal } from './install.js';
export {
  addonsOf,
  findAddonByDomain,
  lessonAddons,
  type AddonRow,
  type LessonAddonRow,
  type ShownAddon,
} from './read.js';
export { setAddonPaused } from './pause.js';
export { addonStop, type AddonStop } from './stopped.js';
export { type AddonAccessRow } from '../schema/addons.js';
