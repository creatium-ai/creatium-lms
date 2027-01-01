import { MessagePeopleQuery } from '@open-lms/contracts';
import { NEW_MESSAGE_PATH } from '../../../_ui/routes';

export type Asked = Record<string, string | string[] | undefined>;
export interface Place {
  /** Left out: my team. */
  courseId?: string;
  search?: string;
}

/** What the address asks for. Null for nothing, or for something that is no place. */
export function placeOf({ course, team, q }: Asked): Place | null {
  const query = MessagePeopleQuery.safeParse({ courseId: course, search: q || undefined });
  const data: Place = query.success ? query.data : {};
  return data.courseId !== undefined || team === '1' ? data : null;
}

export function placePath({ courseId, search }: Place): string {
  const query = new URLSearchParams(courseId === undefined ? { team: '1' } : { course: courseId });
  if (search) {
    query.set('q', search);
  }
  return `${NEW_MESSAGE_PATH}?${query.toString()}`;
}
