import { requireSeen } from '../../seen-name.js';
import { type SentModule } from './library.js';
import { type ReadModule } from './read.js';

type Titled = { id: string; title: string | null };
const titlesOf = (rows: readonly Titled[]) => new Map(rows.map(({ id, title }) => [id, title]));

/** Asked of what was sent: a lesson copied from the library without a title has the one from there. */
export function requireSeenTitles(
  sent: readonly SentModule[],
  stored: readonly ReadModule[],
): void {
  // Apart, as the first module of a course and its lesson can both have the id of the course.
  const modules = titlesOf(stored);
  const items = titlesOf(stored.flatMap((module) => module.items));
  sent.forEach((module, at) => {
    requireSeen(`modules.${at}.title`, module.title, modules.get(module.id ?? ''));
    module.items.forEach((item, place) => {
      const was = 'id' in item ? items.get(item.id ?? '') : undefined;
      requireSeen(`modules.${at}.items.${place}.title`, item.title, was);
    });
  });
}
