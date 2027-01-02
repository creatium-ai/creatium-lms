'use server';

import { connectOtherLms, endSharing, shareCourse } from './changes';
import type { EndResult, SharedResult } from './changes';

// Each argument is read again as untrusted input by the function it is handed to.
export async function shareCourseAction(input: unknown): Promise<SharedResult> {
  return shareCourse(input);
}

export async function connectOtherLmsAction(id: unknown, input: unknown): Promise<SharedResult> {
  return connectOtherLms(id, input);
}

export async function endSharingAction(id: unknown): Promise<EndResult> {
  return endSharing(id);
}
