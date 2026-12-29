import type { Request } from '@playwright/test';

const isPostTo = (path: string, request: Request): boolean =>
  request.method() === 'POST' && new URL(request.url()).pathname === path;

/** The page that answers a sign-in with an email. It sends its own form on at once. */
const isSignIn = (request: Request): boolean =>
  request.isNavigationRequest() && isPostTo('/auth/sign-in', request);

const isSignUpStep = (request: Request): boolean =>
  !request.isNavigationRequest() && isPostTo('/sign-up', request);

interface HandOvers {
  /** Takes note of a request that was answered without an error. */
  answered: (request: Request) => void;
  /** Whether this request may be called aborted. */
  mayAbort: (request: Request) => boolean;
}

/**
 * The browser can go on before it has noted the end of an answer, and then calls that request
 * aborted. It does so with the page that answers a sign-in, and with the last step of the sign-up
 * once the sign-in after it is answered. That can be told only later, so `forgive` takes back a
 * step that was called aborted before.
 */
export function handOvers(forgive: (request: Request) => void): HandOvers {
  const aborted = new Set<Request>();
  const handedOver = new Set<Request>();
  let lastStep: Request | undefined;
  const handOver = (request: Request): void => {
    handedOver.add(request);
    if (aborted.delete(request)) {
      forgive(request);
    }
  };
  return {
    answered(request) {
      if (isSignUpStep(request)) {
        lastStep = request;
      } else if (isSignIn(request)) {
        [request, lastStep].filter((left) => left !== undefined).forEach(handOver);
      }
    },
    mayAbort(request) {
      aborted.add(request);
      return handedOver.has(request);
    },
  };
}
