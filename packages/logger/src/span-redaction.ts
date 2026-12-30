import { type Attributes } from '@opentelemetry/api';
import { type Span, type SpanProcessor } from '@opentelemetry/sdk-trace';

/**
 * Whoever holds the token in one of these addresses plays the video, or plays the course as its
 * learner (in its preview: as its author). For an invite link, on the web or in the API, they join
 * as the person invited. A cmi5 launch has two tokens, and one of them is in the query of the
 * other's address, with its slashes encoded.
 */
const SECRET_PATH =
  /((?:\/|%2F)(?:media(?:\/|%2F)videos(?:\/|%2F)|(?:[sp]|invite|invites(?:\/|%2F)open|cmi5(?:\/|%2F)(?:play|fetch))(?:\/|%2F)(?=[\w.-]{43})))[^/?#\s&%]+/gi;

/** One character of a key, which an address may also hold encoded. */
const IN_KEY = String.raw`(?:[\w-]|%(?:2D|5F|3\d|[46][1-9A-F]|[57][\dA]))`;
/** Any other escape may stand before a key, or a "%" that is none. */
const OTHER = String.raw`%[\dA-F]{2}|%`;

/**
 * Whoever holds a calendar's key reads someone's due dates. So it goes from whatever follows
 * "calendar", also when it was cut off, stands behind an odd sign or is in the query.
 */
const CALENDAR = /((?:\/|%2F)calendar)(\S+)/gi;
const PERHAPS_CUT_OFF = new RegExp(String.raw`(^|[^\w.%-]|${OTHER})(?:${IN_KEY}|\.){20,}`, 'gi');
const KEY_LENGTH = 43;
/**
 * A whole key, or anything longer, as the proxy takes it: with a character too many an address
 * opens nothing, but shows the key all the same. The last group is the extension of a file name.
 */
const WHOLE_KEY = new RegExp(
  String.raw`(^|[^\w%\s"'-]|${OTHER})(${IN_KEY}{${KEY_LENGTH},})(?!${IN_KEY})(?=(\.(?!ics\b)[a-z\d]{1,5}\b)?)`,
  'gi',
);

const LEFT_OUT = '$1[Redacted]';

/** A long file name or a checksum says more in a log than it gives away. */
function unlessFileName(all: string, before: string, run: string, extension?: string): string {
  const isLonger = run.replace(/%../g, '.').length > KEY_LENGTH;
  const isName = extension !== undefined || /^[\da-f]+$/i.test(run);
  return isLonger && isName ? all : `${before}[Redacted]`;
}

/** An address without the secrets in it. For anything that writes an address down. */
export const hidden = (value: string): string =>
  value
    .replace(SECRET_PATH, LEFT_OUT)
    .replace(
      CALENDAR,
      (_all, calendar: string, rest: string) => calendar + rest.replace(PERHAPS_CUT_OFF, LEFT_OUT),
    )
    .replace(WHOLE_KEY, unlessFileName);

/** What somebody typed, such as a search, and where they are. The request log has none of it. */
const LEFT_OUT_WHOLE = new Set([
  'url.query',
  'client.address',
  'network.peer.address',
  'user_agent.original',
]);
/** These hold an address with its query. */
const WITH_QUERY = new Set(['url.full', 'http.url', 'http.target']);

function shown(name: string, value: string): string {
  if (LEFT_OUT_WHOLE.has(name)) {
    return '[Redacted]';
  }
  return hidden(WITH_QUERY.has(name) ? value.replace(/\?.*$/s, '?[Redacted]') : value);
}

function redacted(attributes: Attributes): Attributes {
  const changed = Object.entries(attributes).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && shown(entry[0], entry[1]) !== entry[1],
  );
  return Object.fromEntries(changed.map(([name, value]) => [name, shown(name, value)]));
}

/** Takes all of that out of a span as it starts, before any exporter sees it. */
export const redactAddresses: SpanProcessor = {
  onStart: (span: Span) => void span.setAttributes(redacted(span.attributes)),
  onEnd: () => undefined,
  forceFlush: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
};
