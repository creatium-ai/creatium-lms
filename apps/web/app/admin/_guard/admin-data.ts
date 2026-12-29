import 'server-only';
import { loadMe, type Me } from '../../_api/me';
import { CLOSED_MESSAGE } from '../_ui/state-copy';
import { entryByKey } from '../_menu/menu';
import { decidePage, type AdminState } from './decide';

/** Why the data was not given: what the shell would say, or that the section is closed to them. */
export type DataRefusal = AdminState | { kind: 'page_refused'; requestId: null };

/** The parts of the address a route is declared with, such as `[id]`. */
export type RouteParams = Promise<Partial<Record<string, string>>>;

const PAGE_REFUSED = { kind: 'page_refused', requestId: null } as const;

/**
 * Declares a GET route that a page of the admin area reads from while it is open. It asks the
 * same question as the page: nothing is read before `/me` says the person may open the section.
 * What it reads is sent as JSON; a file brings its own `Response`. The parts of the address are
 * handed to `read` as they came, so nobody looks at them before the decision.
 */
export function adminData<T>(
  key: string,
  read: (query: URLSearchParams, me: Me, params: RouteParams, request: Request) => Promise<T>,
  refuse: (refusal: DataRefusal, request: Request) => T,
  checkRequest?: (request: Request) => Response | null,
) {
  const entry = entryByKey(key);
  return async function GET(
    request: Request,
    { params }: { params: RouteParams } = { params: Promise.resolve({}) },
  ): Promise<Response> {
    const blocked = checkRequest?.(request);
    if (blocked) {
      return blocked;
    }
    const decision = decidePage(await loadMe(), entry);
    // An export can open in its own tab, without a page to explain a refusal.
    if (decision.kind === 'state' && decision.state.kind === 'company_closed') {
      return new Response(CLOSED_MESSAGE, {
        status: 403,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const body =
      decision.kind === 'allow'
        ? await read(new URL(request.url).searchParams, decision.me, params, request)
        : refuse(decision.kind === 'state' ? decision.state : PAGE_REFUSED, request);
    const answer = body instanceof Response ? body : Response.json(body);
    answer.headers.set('Cache-Control', 'no-store');
    return answer;
  };
}
