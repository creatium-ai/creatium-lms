/** What is written in a page is kept by its id, compared as the database writes it. */
export const toPageValues = ({ pageId }: { pageId: string }) => ({
  kind: 'page' as const,
  contentUrl: null,
  completionRule: 'on_confirm' as const,
  pageId: pageId.toLowerCase(),
});
