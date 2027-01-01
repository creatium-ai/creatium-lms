import { badgePath } from '../_copy';

/** Which page of the people with a badge is shown. It lives in the address. */
export interface PeopleState {
  after: string | null;
}

export const peopleHref = (id: string, { after }: PeopleState): string =>
  after === null ? badgePath(id) : `${badgePath(id)}?${new URLSearchParams({ after })}`;
