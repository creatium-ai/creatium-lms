import { readOwnSignInLetter } from '@open-lms/db';
import { companyLookOf } from '../invites/company-look.js';
import { ownSignInMessage } from '../mail/own-sign-in.js';
import { type WriteEmail } from '../mail-queue/send.js';

/** The email that tells somebody of a change to their own sign-in. It has no links. */
export const writeOwnSignIn =
  (webOrigin: string | undefined): WriteEmail =>
  async (db, email) => {
    const letter = await readOwnSignInLetter(db, email);
    const look = letter && (await companyLookOf(db, letter.company.slug, webOrigin));
    return letter && ownSignInMessage(letter, look);
  };
