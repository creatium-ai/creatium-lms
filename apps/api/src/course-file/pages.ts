type Block = { type?: unknown; attrs?: Record<string, unknown> };

/**
 * A page with something else in place of what names each of its pictures. The pictures are blocks
 * of the page itself, never inside another one, and nothing else in a page has a name of ours.
 */
export const withPictures = <Doc extends { content: unknown[] }>(
  doc: Doc,
  named: (picture: string) => string,
): Doc => ({
  ...doc,
  content: doc.content.map((block) => {
    const { type, attrs } = (block ?? {}) as Block;
    return type === 'image' && typeof attrs?.pictureId === 'string'
      ? { ...(block as Block), attrs: { ...attrs, pictureId: named(attrs.pictureId) } }
      : block;
  }),
});

/** What names the pictures of a page, each once. */
export function picturesIn(doc: { content: unknown[] }): string[] {
  const found = new Set<string>();
  withPictures(doc, (picture) => {
    found.add(picture);
    return picture;
  });
  return [...found];
}
