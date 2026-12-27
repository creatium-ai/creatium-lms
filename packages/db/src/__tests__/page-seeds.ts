import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';

/** An item that is a page. It needs the `pageId` of one, too. */
export const PAGE_ITEM = {
  kind: 'page',
  title: 'Read this page',
  contentUrl: null,
  completionRule: 'on_confirm',
} as const;

/** What someone wrote: a line of text, and the pictures given. */
export const pageDoc = (text: string, pictureIds: readonly string[] = []) => ({
  type: 'doc' as const,
  content: [
    { type: 'paragraph', content: [{ type: 'text', text }] },
    ...pictureIds.map((pictureId) => ({ type: 'image', attrs: { pictureId, alt: '' } })),
  ],
});

export async function seedPicture(db: Database, organisationId: string): Promise<string> {
  const [row] = await db
    .insert(schema.lessonPictures)
    .values({ organisationId, contentType: 'image/png', bytes: Buffer.from('x') })
    .returning();
  return row.id;
}

/** A page with a picture in it, which no lesson names yet. */
export async function seedPage(
  db: Database,
  organisationId: string,
  text = 'Real words',
): Promise<{ pageId: string; pictureId: string }> {
  const pictureId = await seedPicture(db, organisationId);
  const [row] = await db
    .insert(schema.lessonPages)
    .values({ organisationId, doc: pageDoc(text, [pictureId]), pictureIds: [pictureId] })
    .returning();
  return { pageId: row.id, pictureId };
}
