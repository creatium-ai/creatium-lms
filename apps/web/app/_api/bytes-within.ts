/** The body when it is within `max` bytes, read no further than that whatever its sender says. */
export async function bytesWithin(
  max: number,
  body: ReadableStream<Uint8Array>,
): Promise<Buffer | null> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return Buffer.concat(parts);
    }
    bytes += value.length;
    if (bytes > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
}
