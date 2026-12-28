import { movedFields } from '../moved-since.js';
import { learningPaths } from '../schema.js';
import { type Database } from '../sign-in.js';
import { pathIn, updatePath } from './paths.js';
import { type PathActor, type PathChanges, type PathWithCourses } from './types.js';

/** `was`: what the sender saw. Left out, the changes are written whatever is there. */
export type PathEdit = PathChanges & { was?: PathChanges };

/** Someone else changed these since the sender saw them, so nothing was saved. */
export interface PathMoved {
  changed: (keyof PathChanges)[];
}

const { title, description } = learningPaths;

/** Changes a path that still is what the sender saw. Undefined when there is no such path. */
export const updateSeenPath = (
  db: Database,
  actor: PathActor,
  id: string,
  { was, ...changes }: PathEdit,
): Promise<PathWithCourses | PathMoved | undefined> =>
  db.transaction(async (tx) => {
    const [now] = await tx
      .select({ title, description })
      .from(learningPaths)
      .where(pathIn(actor.organisationId, id))
      .for('no key update');
    const changed = now ? movedFields(now, changes, was) : [];
    return changed.length > 0 ? { changed } : updatePath(tx, actor, id, changes);
  });
