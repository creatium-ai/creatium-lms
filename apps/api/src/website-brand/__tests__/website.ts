import { type Fetch } from '../../lti/tool-fetch.js';

/** An answer of an invented website: a text is a page or a style sheet, by its address. */
export type Answers = Record<string, string | (() => Response)>;

const typeOf = (address: string) => (address.endsWith('.css') ? 'text/css' : 'text/html');

/** A `fetch` that only knows these addresses, and what it was asked for. */
export function websiteWith(answers: Answers): { fetch: Fetch; asked: string[] } {
  const asked: string[] = [];
  const fetch: Fetch = (input) => {
    const address = String(input);
    asked.push(address);
    const answer = answers[address];
    if (answer === undefined) {
      return Promise.reject(new Error('ENOTFOUND'));
    }
    return Promise.resolve(
      typeof answer === 'string'
        ? new Response(answer, { headers: { 'content-type': typeOf(address) } })
        : answer(),
    );
  };
  return { fetch, asked };
}

export const movedTo = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });
