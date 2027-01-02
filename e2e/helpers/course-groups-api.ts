import { expect, type APIRequestContext } from '@playwright/test';
import { MOCK_API_PORT } from '../mock-api/personas';

/** Gives a course two empty groups and a set of them, for whoever has this token. */
export async function makeGroupSet(
  request: APIRequestContext,
  token: string,
  courseId: string,
  name: string,
): Promise<void> {
  const make = async (path: string, data: object): Promise<string> => {
    const url = `http://localhost:${MOCK_API_PORT}/courses/${courseId}/${path}`;
    const response = await request.post(url, {
      data,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.ok(), 'mock API made it').toBe(true);
    return ((await response.json()) as { id: string }).id;
  };
  const north = await make('groups', { name: 'North', personIds: [] });
  const south = await make('groups', { name: 'South', personIds: [] });
  await make('group-sets', { name, groupIds: [north, south] });
}
