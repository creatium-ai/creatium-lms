import { bytesWithin } from '../_api/bytes-within';

/** Far more than an email, a sign-up pass and an address of our own take together. */
const MAX_BYTES = 16 * 1024;

/** A form of our sign-in pages. Null when it is none, or larger than one of them can be. */
export async function smallForm(request: Request, maxBytes = MAX_BYTES): Promise<FormData | null> {
  try {
    const body = request.body && (await bytesWithin(maxBytes, request.body));
    if (!body) {
      return null;
    }
    const type = request.headers.get('content-type') ?? '';
    return await new Response(new Uint8Array(body), {
      headers: { 'content-type': type },
    }).formData();
  } catch {
    return null;
  }
}
