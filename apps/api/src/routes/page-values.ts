interface Written {
  kind: 'page' | 'scorm';
  pageId: string;
}

/** What is written in a page is kept by its id, compared as the database writes it. */
export const toPageValues = <Kind extends Written['kind']>({
  kind,
  pageId,
}: Written & { kind: Kind }) => ({
  kind,
  contentUrl: null,
  completionRule: kind === 'page' ? ('on_confirm' as const) : ('content_reports' as const),
  pageId: pageId.toLowerCase(),
});
