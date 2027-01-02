// The emails the LMS sends by itself. Any number of servers may take from the queue at once.
export { countNotEmailed, dropWaiting, type NotEmailed } from './of-kind.js';
export { noteLinks } from './no-links.js';
export { endOverdueEmails, removeOldEmails, type EndedRow } from './over.js';
export { noteNoMailServer } from './pause.js';
export { endRestoredEmails } from './restored.js';
export { OWN_SIGN_IN } from './sendable.js';
export { putBackEmails, readForEmail, takeEmail, type TakenEmail } from './take.js';
export { dropEmail, emailFailed, emailNotWritten, emailSent, type Failure } from './went.js';
