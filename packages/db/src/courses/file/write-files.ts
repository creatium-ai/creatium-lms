import { sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import {
  cmi5Packages,
  coursePictures,
  lessonPages,
  lessonPictures,
  scormPackages,
  videoCaptions,
  videos,
} from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { addPackageFiles } from '../package-files.js';
import { type CourseFromFile, type NewPackageRow, type NewVideoFile } from './new-course.js';

const uploaderOf = (actor: AuditActor) => (actor.type === 'scim_token' ? null : actor.id);

export async function addVideo(
  tx: Transaction,
  actor: AuditActor,
  video: NewVideoFile,
): Promise<void> {
  const { captions, completionPercent: _percent, ...row } = video;
  const { organisationId } = actor;
  const now = new Date();
  await tx.insert(videos).values({
    ...row,
    organisationId,
    uploadedBy: uploaderOf(actor),
    state: 'ready',
    expiresAt: now,
    readyAt: now,
  });
  if (captions.length > 0) {
    const all = captions.map((one) => ({ ...one, organisationId, videoId: video.id }));
    await tx.insert(videoCaptions).values(all);
  }
}

export async function addPictures(
  tx: Transaction,
  { id: courseId, organisationId }: CourseRow,
  { cover, pictures }: CourseFromFile,
): Promise<void> {
  if (cover) {
    const picture = await cover.read();
    await tx
      .insert(coursePictures)
      .values({ courseId, organisationId, version: cover.id, ...picture });
  }
  for (const { id, read } of pictures) {
    await tx.insert(lessonPictures).values({ id, organisationId, ...(await read()) });
  }
}

export async function addPages(
  tx: Transaction,
  organisationId: string,
  pages: CourseFromFile['pages'],
) {
  for (const { id, read } of pages) {
    await tx.insert(lessonPages).values({ id, organisationId, ...(await read()) });
  }
}

export async function addPackages(
  tx: Transaction,
  actor: AuditActor,
  { id: courseId, organisationId }: CourseRow,
  packages: readonly NewPackageRow[],
): Promise<void> {
  const uploadedBy = uploaderOf(actor);
  for (const { files, ...row } of packages) {
    const shared = { organisationId, courseId, version: 1, fileCount: files.length, uploadedBy };
    if (row.kind === 'scorm') {
      const { kind: _kind, ...values } = row;
      await tx.insert(scormPackages).values({ ...values, ...shared });
    } else {
      const { kind: _kind, structure: text, ...values } = row;
      const structure = sql`${text}::json`;
      await tx.insert(cmi5Packages).values({ ...values, ...shared, structure });
    }
    await addPackageFiles(tx, row.kind, row.id, files);
  }
}
