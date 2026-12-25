import { notFound, permanentRedirect } from 'next/navigation';
import { allGuides, searchIndex } from '../../_site/docs/library';
import { guidePage } from '../../_site/docs/page';
import { missingPage } from '../../_site/docs/missing';
import { showsFrontPage } from '../../_site/settings';

export const dynamic = 'force-dynamic';

async function markdownOf(file: string): Promise<Response | null> {
  const guide = (await allGuides()).find((other) => other.file === file);
  return guide
    ? new Response(guide.markdown, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
    : null;
}

/** Addresses that lead elsewhere. The website had a guide to learning paths before. */
const MOVED: ReadonlyMap<string, string> = new Map(
  Object.entries({
    introduction: '/docs',
    'learning-paths': '/docs/courses',
    'learning-paths.md': '/docs/courses.md',
  }),
);

async function answerFor(path: readonly string[]): Promise<Response | null> {
  const [name = null] = path;
  if (path.length > 1) {
    return null;
  }
  if (name === 'search.json') {
    return Response.json(await searchIndex());
  }
  return name?.endsWith('.md') ? markdownOf(name.slice(0, -3)) : guidePage(name);
}

interface Context {
  params: Promise<{ guide?: string[] }>;
}

/** The docs of the front page: a guide, its text (`.md`), and what the search box looks through. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  if (!showsFrontPage()) {
    notFound();
  }
  const path = (await params).guide ?? [];
  const moved = path.length === 1 ? MOVED.get(path[0]!) : undefined;
  if (moved) {
    permanentRedirect(moved);
  }
  return (await answerFor(path)) ?? missingPage();
}
