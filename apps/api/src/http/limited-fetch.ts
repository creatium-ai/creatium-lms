import { textWithin } from '@open-lms/connectors/read-answer';

type Fetch = typeof fetch;

/**
 * For whatever a sign-in server or Google answers: accounts, tokens, addresses and keys. The
 * largest public key set known here, of a provider with many customers, has 13 KB. The longest is
 * the list of roles of a sign-in server, which can have thousands of them.
 */
export const SIGN_IN_ANSWER_BYTES = 4 * 1024 * 1024;

/** `fetch` for whoever reads an answer by itself. Only a 200 is read, and up to `most` bytes. */
export const limitedFetch =
  (fetchFn: Fetch, most: number): Fetch =>
  async (url, init) => {
    const response = await fetchFn(url, init);
    if (response.status !== 200) {
      // Nobody reads it, and an unread body keeps its connection.
      await response.body?.cancel();
      return response;
    }
    return new Response(await textWithin(response, { most, signal: init?.signal }), {
      status: 200,
    });
  };
