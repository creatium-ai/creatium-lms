import { PageMarkdown, PageMarkdownQuery, PageParams } from '@open-lms/contracts';
import { type Database, findPage } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { pageBlocks } from '../lesson-pages/markdown/blocks.js';
import { partOf } from '../lesson-pages/markdown/part.js';
import { noSuchPage } from './lesson-pages.js';
import { lessonPageTool } from './managed-course-tools.js';

/**
 * A written page as Markdown. Unlike the route that gives the page itself, it does not refuse a
 * page that holds something this version does not know: a note stands in its place.
 */
export function registerLessonPageMarkdown(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/lesson-pages/:pageId/markdown',
    access: 'courses.manage',
    params: PageParams,
    query: PageMarkdownQuery,
    response: PageMarkdown,
    errors: ['not_found'],
    mcp: lessonPageTool,
    handler: async ({ principal, params, query: { from }, log }) => {
      const page = await findPage(db(), principal.organisationId, params.pageId);
      if (!page) {
        throw noSuchPage();
      }
      const { id, revision, doc } = page;
      const part = partOf(pageBlocks(doc), from);
      log({
        level: 'info',
        msg: 'lesson page read as markdown',
        pageId: id,
        revision,
        from,
        nextBlock: part.nextBlock,
      });
      return { id, revision, ...part };
    },
  });
}
