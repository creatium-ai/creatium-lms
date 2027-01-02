import { expect, type APIRequestContext } from '@playwright/test';
import type { MockAttempt } from '../mock-api/courses';
import { MOCK_API_PORT } from '../mock-api/personas';
import type { CallName } from '../mock-api/sessions';

const MOCK_API_URL = `http://localhost:${MOCK_API_PORT}`;

export type Control =
  /** A trainer says the learner was at the classroom session they signed up for. */
  | { action: 'mark-present'; itemId: string }
  /** They have a place on a date in the meeting room, which goes on now. */
  | { action: 'open-room'; itemId: string }
  /** With a comment, changes are asked for. Without one, the work is accepted. */
  | { action: 'review-hand-in'; itemId: string; comment?: string }
  | { action: 'prerequisite'; courseId: string }
  | { action: 'in-order'; courseId: string }
  | {
      action:
        | 'expire'
        | 'restore'
        | 'deactivate'
        | 'slow-reports'
        | 'packages-off'
        | 'explain-lessons'
        | 'paths-down'
        | 'no-skills'
        | 'no-choices'
        | 'no-connectors'
        | 'no-coach-memory'
        | 'reading-connector'
        | 'connector-read';
    }
  | {
      action:
        | 'fail-lists'
        | 'fail-profiles'
        | 'fail-outlines'
        | 'fail-reports'
        | 'fail-launches'
        | 'lose-answers'
        | 'fail-saves'
        | 'fail-names'
        | 'fail-connectors'
        | 'fail-calendar'
        | 'fail-notices'
        | 'fail-choices'
        | 'short-launches'
        | 'short-playback'
        | 'slow-answers';
      count: number;
    }
  | { action: 'unpublish' | 'remove' | 'replace-file' | 'mark-complete'; courseId: string }
  | { action: 'certificate-ends'; courseId: string; count: number }
  | { action: 'set-due'; courseId: string; dueAt: string }
  | { action: 'set-course-titles'; title: string }
  | { action: 'set-end'; courseId: string; endsAt: string | null }
  | { action: 'opens-at'; courseId: string; itemId: string; opensAt: string }
  | {
      action: 'waits-for';
      courseId: string;
      itemId: string;
      waitsFor: { id: string; percent?: number };
    }
  | { action: 'remove-item' | 'optional-item' | 'for-others'; courseId: string; itemId: string };

/** Makes something change behind the learner's back: what a test needs to go wrong. */
export async function change(
  request: APIRequestContext,
  token: string,
  control: Control,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/__learning/control`, {
    params: { token },
    data: control,
  });
  expect(response.ok(), 'mock API took the change').toBe(true);
}

/** Launches the course as this learner's other device would: not through this browser. */
export async function launchElsewhere(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/me/courses/${courseId}/launch`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.ok(), 'mock API launched the course').toBe(true);
}

/** The same for a coach, which has a launch of its own. */
export async function launchCoachElsewhere(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<void> {
  const response = await request.post(`${MOCK_API_URL}/me/courses/${courseId}/context-launch`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.ok(), 'mock API launched the coach').toBe(true);
}

export interface Stored {
  calls: Record<CallName, number>;
  attempt: MockAttempt | null;
  completedAt: string | null;
}

/** What the mock API has stored for this test's learner and one course, or one item of it. */
export async function stored(
  request: APIRequestContext,
  token: string,
  courseId: string,
): Promise<Stored> {
  const response = await request.get(`${MOCK_API_URL}/__learning/state`, {
    params: { token, courseId },
  });
  expect(response.ok(), 'mock API answered').toBe(true);
  return (await response.json()) as Stored;
}
