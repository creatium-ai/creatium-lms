// Emails before and after the due date of a course, by way of the mail queue.
export { readDueLetter, type DueLetter, type DueLetterCourse } from './letter.js';
export { readManagerLetter, type ManagerLetter } from './manager-letter.js';
export { readFinishedLetter, type FinishedLetter } from './finished-letter.js';
export { companiesToRemind, queueReminders } from './look.js';
export * from './settings.js';
