import { eq, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { CompanyLimitError, companyLimits } from './company-limits.js';
import { lessonFileBytes } from './lesson-files/in-use.js';
import { organisations, users } from './schema.js';
import { type Database } from './sign-in.js';
import { isInUse } from './videos/in-use.js';

const MIB = 1024 ** 2;
const LAUNCH_DATA = 'LMS.LaunchData';

const pictureBytes = (table: string) =>
  sql`(select octet_length(bytes) from ${sql.identifier(table)} where organisation_id = organisations.id)`;

const pictures = {
  logo: pictureBytes('brand_logos'),
  icon: pictureBytes('brand_icons'),
  background: pictureBytes('learner_backgrounds'),
  signIn: pictureBytes('sign_in_pictures'),
  adminHome: pictureBytes('admin_home_pictures'),
  coach: sql`(select octet_length(picture_bytes) from ai_coaches where organisation_id = organisations.id)`,
};

interface Document {
  userId: string;
  registrationId: string | null;
  documentId: string;
}

/** The uploaded picture of one course. */
interface CoursePicture {
  courseId: string;
}

/** The captions of one video in one language. */
interface Captions {
  videoId: string;
  language: string;
}

type Replacing = keyof typeof pictures | Document | CoursePicture | Captions | { fontSlot: number };

/** Only a local fixture has the company font table until its migration is allocated. */
export function localCompanyFonts() {
  const local = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
  return local && process.env.LMS_COMPANY_FONT_LOCAL === 'true';
}

/** The files of an upload are stored once, however many packages play from them. */
const packageBytes = (table: 'scorm_packages' | 'cmi5_packages') => sql`(select sum(bytes) from (
  select max(total_bytes) as bytes from ${sql.identifier(table)}
  where organisation_id = organisations.id group by storage_prefix) as uploads)`;

/** The course files the LMS made by itself. One that a newer file replaced no longer counts. */
const backupBytes = sql`(select sum(b.byte_size) from course_backups b
  where b.organisation_id = organisations.id and b.ready_at is not null and b.replaced_at is null)`;

/** A file counts once while any course or item plays it: a copied course plays that of the first. */
const videoBytes = sql`(select sum(v.byte_size) from videos v
  where v.organisation_id = organisations.id and (
    (v.state = 'ready' and ${isInUse(sql`v.id`)})
    or (v.state in ('uploading', 'completing') and v.expires_at > now()
      and v.course_id is not null)))`;

/**
 * Select alongside organisations. Each version of a package keeps its files. An open video
 * reserves its announced bytes until cancellation or expiry. A detached file awaiting the
 * sweep no longer belongs to any course. A lesson's PDF, Word file or slide deck counts from its
 * first byte until the sweep takes it. LMS-generated launch data is not an uploaded file.
 */
export const companyStorageBytes = sql<number>`(
  coalesce(${packageBytes('scorm_packages')}, 0)
  + coalesce(${packageBytes('cmi5_packages')}, 0)
  + coalesce(${videoBytes}, 0)
  + coalesce(${lessonFileBytes}, 0)
  + coalesce(${backupBytes}, 0)
  + coalesce((select sum(octet_length(t.vtt)) from video_captions t
    where t.organisation_id = organisations.id
      and ${isInUse(sql`t.video_id`)}), 0)
  + coalesce(${pictures.logo}, 0)
  + coalesce(${pictures.icon}, 0)
  + coalesce(${pictures.background}, 0)
  + coalesce(${pictures.signIn}, 0)
  + coalesce(${pictures.adminHome}, 0)
  + coalesce(${pictures.coach}, 0)
  + coalesce((select sum(octet_length(bytes)) from course_pictures where organisation_id = organisations.id), 0)
  + coalesce((select sum(octet_length(bytes)) from lesson_pictures where organisation_id = organisations.id), 0)
  + coalesce((select sum(octet_length(bytes)) from prior_learning_files where organisation_id = organisations.id), 0)
  + coalesce((select sum(octet_length(bytes)) from hand_in_files where organisation_id = organisations.id), 0)
  + coalesce((select sum(octet_length(d.content)) from xapi_documents d
    join users u on u.id = d.user_id where u.organisation_id = organisations.id
    and (d.registration_id is null or d.document_id <> ${LAUNCH_DATA})), 0)
)`.mapWith(Number);

/** The same total is used for the operator view and every kind of upload. */
export function currentStorageBytes() {
  if (!localCompanyFonts()) {
    return companyStorageBytes;
  }
  return sql<number>`(${companyStorageBytes} +
    coalesce((select sum(octet_length(bytes)) from brand_fonts
      where organisation_id = organisations.id), 0))`.mapWith(Number);
}

function replacedBytes(file: Replacing | undefined) {
  if (!file) {
    return sql`0`;
  }
  if (typeof file === 'string') {
    return pictures[file];
  }
  if ('fontSlot' in file) {
    return sql`(select octet_length(bytes) from brand_fonts
      where organisation_id = organisations.id and slot = ${file.fontSlot})`;
  }
  if ('courseId' in file) {
    return sql`(select octet_length(bytes) from course_pictures
      where organisation_id = organisations.id and course_id = ${file.courseId})`;
  }
  if ('language' in file) {
    return sql`(select octet_length(vtt) from video_captions
      where organisation_id = organisations.id and video_id = ${file.videoId}
      and language = ${file.language})`;
  }
  return sql`(select octet_length(d.content) from xapi_documents d
    join users u on u.id = d.user_id where u.organisation_id = organisations.id
    and d.user_id = ${file.userId} and d.registration_id is not distinct from ${file.registrationId}::uuid
    and d.document_id = ${file.documentId})`;
}

/** Before taking an upload. For an unknown size require space for at least one byte. */
export async function checkCompanyStorage(
  db: Database,
  organisationId: string,
  bytes: number,
  replacing?: Replacing,
): Promise<void> {
  const { maxStorageMb } = companyLimits();
  if (maxStorageMb === undefined) {
    return;
  }
  const [row] = await db
    .select({
      used: currentStorageBytes(),
      old: sql<number>`coalesce(${replacedBytes(replacing)}, 0)`,
    })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  if (replacing && bytes <= row.old) {
    return;
  }
  if (row.used + bytes - row.old > maxStorageMb * MIB) {
    throw new CompanyLimitError('storage', maxStorageMb);
  }
}

/** Each writer gets a fresh count after the preceding writer has committed, across API servers. */
export async function holdCompanyStorage(
  tx: Transaction,
  organisationId: string,
  bytes: number,
  replacing?: Replacing,
): Promise<void> {
  // Unlimited uploads can proceed together but still finish before or after a close.
  const lock = companyLimits().maxStorageMb === undefined ? 'share' : 'no key update';
  await holdOpenCompany(tx, organisationId, lock);
  await checkCompanyStorage(tx, organisationId, bytes, replacing);
}

/** State and Agent Profile may contain arbitrary binary files. The LMS writes launch data itself. */
export async function holdDocumentStorage(tx: Transaction, file: Document, bytes: number) {
  if (file.registrationId !== null && file.documentId === LAUNCH_DATA) {
    return;
  }
  const [owner] = await tx
    .select({ organisationId: users.organisationId })
    .from(users)
    .where(eq(users.id, file.userId));
  await holdCompanyStorage(tx, owner.organisationId, bytes, file);
}
