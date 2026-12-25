/** Far more than an email, a sign-up pass and an address of our own take together. */
const MAX_BYTES = 16 * 1024;

/** The body when it is within `MAX_BYTES`, read no further than that whatever its sender says. */
async function smallBody(body: ReadableStream<Uint8Array>): Promise<Uint8Array[] | null> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return parts;
    }
    bytes += value.length;
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
}

/** A form of our sign-in pages. Null when it is none, or larger than one of them can be. */
export async function smallForm(request: Request): Promise<FormData | null> {
  try {
    const parts = request.body && (await smallBody(request.body));
    if (!parts) {
      return null;
    }
    const type = request.headers.get('content-type') ?? '';
    return await new Response(Buffer.concat(parts), {
      headers: { 'content-type': type },
    }).formData();
  } catch {
    return null;
  }
}
