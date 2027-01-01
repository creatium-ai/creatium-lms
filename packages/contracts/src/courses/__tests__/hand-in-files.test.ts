import { describe, expect, it } from 'vitest';
import {
  AssignmentInput,
  HAND_IN_FILE_LIMITS,
  HandInWorkBody,
  KeepHandInFileQuery,
} from '../index.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const work = { format: 'text', text: 'My plan' };
const task = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] };

describe('files beside the work for an assignment', () => {
  it('are named by their ids, up to the most of one version, and can be left out', () => {
    const files = Array.from({ length: HAND_IN_FILE_LIMITS.files }, () => id);
    expect(HandInWorkBody.parse({ id, work, files }).files).toHaveLength(files.length);
    expect(HandInWorkBody.parse({ id, work })).not.toHaveProperty('files');
    expect(HandInWorkBody.safeParse({ id, work, files: [...files, id] }).success).toBe(false);
  });

  it('never stand alone', () => {
    expect(HandInWorkBody.safeParse({ id, files: [id] }).success).toBe(false);
  });

  it('are let by the author, who can also say nothing of them', () => {
    expect(AssignmentInput.parse({ ...task, files: true }).files).toBe(true);
    expect(AssignmentInput.parse(task)).not.toHaveProperty('files');
    expect(AssignmentInput.safeParse({ ...task, accepts: [], files: true }).success).toBe(false);
  });

  it('have a name without a path', () => {
    expect(KeepHandInFileQuery.safeParse({ fileName: 'My plan.pdf' }).success).toBe(true);
    expect(KeepHandInFileQuery.safeParse({ fileName: '../plan.pdf' }).success).toBe(false);
  });
});
