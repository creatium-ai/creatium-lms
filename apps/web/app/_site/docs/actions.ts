import { escape } from '../document';
import { siteBrand, siteOrigin } from '../settings';
import { CHEVRON } from './markdown';
import type { Guide } from './menu';

// What an assistant gets from the buttons. Short, with the guide as a link: Windows cuts app links
// at about 2,000 characters.
function question(guide: Guide): string {
  const { name } = siteBrand();
  const docs = `${siteOrigin() ?? ''}/docs`;
  const address = `${docs}/${guide.file}.md`;
  return guide.install
    ? `Help me install ${name} with this guide:\n${address}\n\nRead it first, with the rules in ${docs}/deploy-with-ai.md. If you cannot open them, tell me and I will paste them.\n\nIf you can run commands, run them. If not, give me one step at a time. Ask me before you create anything that costs money. Never ask me for a password or key.`
    : `Help me with this guide for ${name}:\n${address}\n\nRead it first. If you cannot open it, tell me and I will paste it. Never ask me for a password or key.`;
}

// The app's own link first (site.js tries it), then the website. ChatGPT's app answers to codex://.
const CHATS = [
  {
    logo: 'claude',
    name: 'Claude',
    web: 'https://claude.ai/new?q=',
    app: 'claude://claude.ai/new?q=',
  },
  {
    logo: 'openai',
    name: 'ChatGPT',
    web: 'https://chatgpt.com/?q=',
    app: 'codex://new?prompt=',
  },
] as const;

/** The row of buttons under a guide's first line. */
export function actions(guide: Guide): string {
  const asked = encodeURIComponent(question(guide)).replace(/'/g, '%27');
  const verb = guide.install || guide.file === 'deploy-with-ai' ? 'Install with' : 'Open in';
  const chats = CHATS.map(
    ({ logo, name, web, app }, index) =>
      `<a class="act${index === 0 ? ' main' : ''}" href="${escape(web + asked)}" data-app="${escape(app + asked)}" target="_blank" rel="noopener"><img src="/assets/site/img/${logo}.svg" alt="">${verb} ${name}</a>`,
  ).join('');
  return `<div class="acts">${chats}<div class="split"><button class="act" data-one>Copy page</button><button class="act more" data-more aria-label="More ways to use this page" aria-expanded="false">${CHEVRON}</button><div class="pop" hidden><button data-raw>View as Markdown<small>See this page as plain text</small></button><a href="/docs/${guide.file}.md" download>Download the .md file<small>${guide.file}.md</small></a><button data-all>Copy every guide<small>All pages in one go, for an assistant</small></button></div></div></div>`;
}
