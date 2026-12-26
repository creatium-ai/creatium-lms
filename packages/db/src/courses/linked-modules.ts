import { linkColumns, type LinkActivityName, type LinkOpeningName } from './content-values.js';

/** One link to open. `type` is what someone does there; `link` is a web page. */
export interface LinkedItem {
  type: 'link' | LinkActivityName;
  title: string;
  description: string | null;
  url: string;
  /** Left out, it opens in a new tab. Not every site can be shown inside the course page. */
  openIn?: LinkOpeningName;
  /** Its frame may use the microphone, the camera and the screen: a coach, roleplay or simulation. */
  mayRecord?: boolean;
}

/** A course with every lesson as a link, as it is written down in a file. */
export interface LinkedCourse {
  title: string;
  description: string | null;
  category: string | null;
  objectives: string[];
  modules: { title: string; items: LinkedItem[] }[];
}

/** Every type is kept as a link, done when the learner says so, and labelled with what it is. */
export const contentOf = ({ type, url, openIn, mayRecord }: LinkedItem) =>
  ({
    kind: 'link',
    contentUrl: url,
    completionRule: 'on_confirm',
    ...linkColumns({ activity: type === 'link' ? null : type, openIn, mayRecord }),
  }) as const;

/** The rows of a course's modules and of their items, each item next to what it is made from. */
export function rowsOf(
  course: { organisationId: string; courseId: string },
  modules: LinkedCourse['modules'],
) {
  const placed = modules.map(({ title, items }, position) => ({
    row: { ...course, id: crypto.randomUUID(), title, position },
    items,
  }));
  return {
    modules: placed.map(({ row }) => row),
    items: placed.flatMap(({ row: { id: moduleId }, items }) =>
      items.map((item, position) => ({
        item,
        row: {
          ...course,
          ...contentOf(item),
          moduleId,
          position,
          title: item.title,
          description: item.description,
        },
      })),
    ),
  };
}
