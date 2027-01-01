import { COMMUNITY_PATH, discussionPath } from '../_ui/routes';

const LONGEST_SEARCH = 100;

/** What the address of a list asks for. */
export interface Asked {
  /** The course whose posts they are. Left out: the whole company. */
  courseId?: string;
  search?: string;
  cursor?: string;
}
export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

const wordIn = (params: SearchParams, name: string): string | undefined => {
  const value = params[name];
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? undefined : text;
};

export function askedOf(params: SearchParams): Asked {
  const search = wordIn(params, 'search')?.slice(0, LONGEST_SEARCH);
  const cursor = wordIn(params, 'cursor');
  return { ...(search && { search }), ...(cursor && { cursor }) };
}

/** The address of a list, as `askedOf` reads it. */
export function spacePath({ courseId, search, cursor }: Asked): string {
  const path = courseId === undefined ? COMMUNITY_PATH : discussionPath(courseId);
  const query = new URLSearchParams({ ...(search && { search }), ...(cursor && { cursor }) });
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}
