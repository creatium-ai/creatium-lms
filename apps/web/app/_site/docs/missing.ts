import { answer, logo } from '../document';
import { siteBrand } from '../settings';

/** For an address under /docs that has no guide. */
export function missingPage(): Response {
  const { name, logoOnLight } = siteBrand();
  const [picture, text] = logo(logoOnLight, name);
  return answer({
    status: 404,
    title: `Page not found | ${name}`,
    description: 'This page does not exist.',
    path: '/docs',
    body: `<div id="docs-view"><header class="bar"><a class="brand" href="/"><img src="${picture}" alt=""><span>${text}</span></a></header><main class="lost"><h1>This page took a day off.</h1><p>It may have moved, or the address may be mistyped.</p><a class="go" href="/docs">Go to the docs</a></main></div>`,
  });
}
