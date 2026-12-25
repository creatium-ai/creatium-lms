/** What a page framed here may use. */
export const FRAME_PLAYS = 'autoplay; fullscreen';
export const FRAME_NEEDS = `microphone; camera; ${FRAME_PLAYS}; display-capture`;
// It runs its own site with its own sign-in, but cannot move this page to another address.
export const FRAME_LIMITS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation';

/** The other site's origin, or null when the address must not be framed here. */
export function frameOrigin(launchUrl: string, ownOrigin: string): string | null {
  if (!URL.canParse(launchUrl)) {
    return null;
  }
  const { protocol, origin } = new URL(launchUrl);
  const isWeb = protocol === 'https:' || protocol === 'http:';
  // A page of this very site would run with the learner's own sign-in.
  return isWeb && origin !== ownOrigin ? origin : null;
}
