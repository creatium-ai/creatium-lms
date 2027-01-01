'use server';

import { changeRequests, readRequests, type RequestsResult } from './change';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function changeRequestsAction(input: unknown): Promise<RequestsResult> {
  return changeRequests(input);
}

export async function readRequestsAction(): Promise<boolean | null> {
  return readRequests();
}
