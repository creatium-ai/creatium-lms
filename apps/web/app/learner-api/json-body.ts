import 'server-only';
import { bytesWithin } from '../_api/bytes-within';

/** The most the API takes in a JSON body, so nothing larger is worth reading. */
export const MAX_JSON_BYTES = 1024 * 1024;

export type JsonBody = { value: unknown } | 'validation_failed' | 'payload_too_large';

/** Reads a request's JSON body, or says why it is not taken. */
export async function jsonBody(request: Request): Promise<JsonBody> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return 'validation_failed';
  }
  if (Number(request.headers.get('content-length')) > MAX_JSON_BYTES) {
    return 'payload_too_large';
  }
  try {
    if (!request.body) {
      return 'validation_failed';
    }
    const bytes = await bytesWithin(MAX_JSON_BYTES, request.body);
    return bytes === null
      ? 'payload_too_large'
      : { value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return 'validation_failed';
  }
}
