import 'server-only';

/** The browser's way to the admin API calls: the same same-origin route handlers as the learner's. */
export {
  learnerPicture as adminPicture,
  learnerRoute as adminRoute,
  learnerZip as adminZip,
} from '../learner-api/learner-route';
export { savedFile as adminSavedFile } from '../learner-api/saved-file';
