import 'server-only';
import { notFound } from 'next/navigation';
import { DESCRIPTION } from '../front-page';
import { showsFrontPage, siteBrand, siteOrigin } from '../settings';
import { allGuides, allMarkdown } from './library';
import { GUIDE_GROUPS } from './menu';

/** Plain text for an AI assistant, while the front page is on. */
export async function plainText(write: () => Promise<string>): Promise<Response> {
  if (!showsFrontPage()) {
    notFound();
  }
  return new Response(await write(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

/** What "Copy the prompt" on the front page copies: what to do, then every guide. */
export async function installPrompt(): Promise<string> {
  const guide = (await allGuides()).find(({ file }) => file === 'deploy-with-ai');
  const prompt = guide?.markdown.split('```')[1]?.replace(/^text\n/, '') ?? '';
  return `${prompt}\n${await allMarkdown()}`;
}

/** The list of guides, in the form of llmstxt.org. */
export async function guideList(): Promise<string> {
  const guides = await allGuides();
  const lines = GUIDE_GROUPS.map(({ title }) => {
    const pages = guides.filter(({ group }) => group === title);
    const links = pages.map(
      (page) => `- [${page.title}](${siteOrigin() ?? ''}/docs/${page.file}.md): ${page.lead}`,
    );
    return `\n## ${title}\n\n${links.join('\n')}\n`;
  });
  return `# ${siteBrand().name}\n\n> ${DESCRIPTION} Licensed under AGPL-3.0.\n\nAn AI assistant installing it should read deploy-with-ai.md first, then one install guide.\n${lines.join('')}`;
}
