import { type ReadyCourse } from '@open-lms/db';

/** An invented course with one link. The database refuses one without a title. */
export const readyCourse = (title: string): ReadyCourse => ({
  title,
  description: null,
  category: null,
  objectives: [],
  modules: [
    {
      title: 'Lessons',
      items: [
        { type: 'video', title: 'Watch', description: null, url: `https://example.org/${title}` },
      ],
    },
  ],
});
