import { ne } from 'drizzle-orm';
import { users } from '../schema.js';

/** What says that a person came from another LMS. They get no email and no other way to sign in. */
export const FROM_OTHER_LMS = 'lti';

/** They come in from there only, so no email ties a sign-in to them. */
export const notFromOtherLms = ne(users.source, FROM_OTHER_LMS);
