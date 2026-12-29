import { PAGE_ITEM, seedCourse, seedItem, seedModule, seedPage } from '@open-lms/db/testing';
import { type Db } from './things.js';

/** A course nobody learns from yet, which is the only kind an assistant may change. */
export interface DraftThings {
  draftCourse: string;
  draftModule: string;
  draftItem: string;
  draftPage: string;
}

export async function seedDraft(db: Db, organisationId: string): Promise<DraftThings> {
  const courseId = await seedCourse(db, organisationId, {
    title: 'Real draft',
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const module = await seedModule(db, { organisationId, courseId }, 0, 'Real module');
  const { pageId } = await seedPage(db, organisationId, 'Real page');
  await seedItem(db, module, 1, { ...PAGE_ITEM, pageId });
  return {
    draftCourse: courseId,
    draftModule: module.id,
    draftItem: await seedItem(db, module, 0, { title: 'Real lesson' }),
    draftPage: pageId,
  };
}
