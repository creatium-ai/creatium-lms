import type { APIRequestContext } from '@playwright/test';
import { expect } from '../../../fixtures/test';
import { FIXTURES } from '../../../mock-api/people-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';

/** Three people in the course, and a set of two groups with only one of them in it. */
export async function makeGardens(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<void> {
  const at = `http://localhost:${MOCK_API_PORT}/courses/${courseId}`;
  const headers = { authorization: `Bearer ${token}` };
  const people = [FIXTURES.plain, FIXTURES.twoSources, FIXTURES.longName];
  for (const person of people) {
    const put = await request.put(`${at}/enrolments/${person}`, { headers, data: {} });
    expect(put.ok(), 'mock API enrolled them').toBe(true);
  }
  const make = async (path: string, data: object): Promise<string> => {
    const made = await request.post(`${at}/${path}`, { headers, data });
    expect(made.ok(), 'mock API made it').toBe(true);
    return ((await made.json()) as { id: string }).id;
  };
  const north = await make('groups', { name: 'North garden', personIds: people.slice(0, 1) });
  const south = await make('groups', { name: 'South garden', personIds: [] });
  await make('group-sets', { name: 'Gardens', groupIds: [north, south] });
}
