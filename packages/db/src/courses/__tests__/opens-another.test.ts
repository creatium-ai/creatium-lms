import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../../audit.js';
import { endUploadsOf } from '../../videos/end-uploads.js';
import { endUploadsFor } from '../opens-another.js';

vi.mock('../../videos/end-uploads.js', () => ({ endUploadsOf: vi.fn() }));

const transaction = {} as Transaction;
const course = {
  id: 'course-id',
  kind: 'lti',
  contentUrl: '',
  videoId: null,
  ltiToolId: 'first-tool',
  launchTargetId: null,
} as const;

describe('open video uploads when the course points to an LTI tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ends the course uploads when a different tool takes its place', async () => {
    const next = { ...course, ltiToolId: 'second-tool' };
    await endUploadsFor(transaction, course, next, {
      kind: 'lti',
      contentUrl: '',
      ltiToolId: next.ltiToolId,
      completionRule: 'tool_reports',
    });

    expect(endUploadsOf).toHaveBeenCalledExactlyOnceWith(transaction, course.id);
  });

  it('leaves the uploads open when the course still uses the same tool', async () => {
    await endUploadsFor(
      transaction,
      course,
      { ...course },
      {
        kind: 'lti',
        contentUrl: '',
        ltiToolId: course.ltiToolId,
        completionRule: 'tool_reports',
      },
    );

    expect(endUploadsOf).not.toHaveBeenCalled();
  });
});
