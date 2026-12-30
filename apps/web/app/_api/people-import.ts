import 'server-only';
import {
  IMPORT_LIMITS,
  ImportCheckResponse,
  ImportQuery,
  ImportResponse,
} from '@open-lms/contracts';
import type { ApiCallContext } from './call';
import { forwardFile, refusedHere } from './forward-file';

const { bytes } = IMPORT_LIMITS;

// Only what the page may ask for is handed on. Nothing asked is as the page works without it.
const Asked = ImportQuery.pick({ updateExisting: true, changes: true, columns: true });
function askedOf(request: Request) {
  const asked = Asked.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  return asked.success
    ? {
        changes: asked.data.changes,
        columns: asked.data.columns,
        updateExisting: asked.data.updateExisting ? 'true' : undefined,
      }
    : undefined;
}

/** What an import of this file would do. Nothing is changed. */
export async function forwardImportCheck(request: Request, context?: ApiCallContext) {
  const asked = askedOf(request);
  if (!asked) {
    return refusedHere('validation_failed', 400);
  }
  const query = { updateExisting: asked.updateExisting };
  const call = { path: '/people/import/check', query, shape: ImportCheckResponse, bytes };
  return forwardFile(call, request, context);
}

/**
 * Adds the new people of the file, and when asked changes those who are here as the check showed.
 * Lines that cannot be used are left out and counted.
 */
export async function forwardImport(request: Request, context?: ApiCallContext) {
  const asked = askedOf(request);
  if (!asked) {
    return refusedHere('validation_failed', 400);
  }
  const query = { skipRefused: 'true', ...asked };
  return forwardFile(
    { path: '/people/import', query, shape: ImportResponse, bytes },
    request,
    context,
  );
}
