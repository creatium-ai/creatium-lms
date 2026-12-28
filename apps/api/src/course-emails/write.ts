import { readCourseLetter, type Database } from '@open-lms/db';
import { companyLookOf } from '../invites/company-look.js';
import { newCoursesMessage, type CourseMailLinks } from '../mail/course-message.js';
import { type WriteEmail } from '../mail-queue/send.js';

/** Where the links of an email to a learner lead, and how the company looks. */
export async function linksFor(
  db: Database,
  webOrigin: string,
  slug: string | null,
): Promise<CourseMailLinks> {
  const company = await companyLookOf(db, slug, webOrigin);
  // With the company in the address, somebody who is signed out gets that company's sign-in.
  const home = company ? `${webOrigin}/${company.slug}` : webOrigin;
  return {
    courseUrl: (id) => `${home}/courses/${id}`,
    coursesUrl: company ? home : `${webOrigin}/courses`,
    logoUrl: company?.logoUrl,
    primaryColor: company?.color,
  };
}

/** The email that tells somebody of the courses they got. */
export const writeNewCourses =
  (webOrigin: string): WriteEmail =>
  async (db, email) => {
    const letter = await readCourseLetter(db, email);
    return letter && newCoursesMessage(letter, await linksFor(db, webOrigin, letter.company.slug));
  };
