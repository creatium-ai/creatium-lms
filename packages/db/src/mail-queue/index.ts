// The emails the LMS sends by itself. Any number of servers may take from the queue at once.
export { endOverdueEmails, removeOldEmails, type EndedRow } from './over.js';
export { noteNoMailServer } from './pause.js';
export { endRestoredEmails } from './restored.js';
export { putBackEmails, takeEmail, type TakenEmail } from './take.js';
export { dropEmail, emailFailed, emailNotWritten, emailSent, type Failure } from './went.js';
