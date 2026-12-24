/** A file of the front page that does not exist. Without this, the app would answer with a page. */
export const GET = (): Response =>
  new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
