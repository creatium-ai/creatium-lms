// Express a wall clock reading as milliseconds on a nominal UTC clock. Never parse
// the user's date in the test machine's zone when preparing another zone's rules.
const minute = 60000;
export const dayMs = 86400000;
export const compact = (date) => new Date(date).toISOString().slice(0, 19).replaceAll(/[-:]/g, '');

export function zoneClock(zone) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
  return (instant) => {
    const value = format.formatToParts(instant).find((p) => p.type === 'timeZoneName').value;
    if (value === 'GMT') {
      return 0;
    }
    const [, sign, hours, minutes] = /^GMT([+-])(\d\d):(\d\d)$/.exec(value);
    return (sign === '+' ? 1 : -1) * (Number(hours) * 60 + Number(minutes));
  };
}

// The earlier occurrence wins in a repeated hour. Reject gaps, including skipped days.
export function instantOf(wall, offset) {
  const offsets = new Set([offset(wall - dayMs), offset(wall), offset(wall + dayMs)]);
  for (const minutes of offsets) {
    const instant = wall - minutes * minute;
    if (offset(instant) === minutes) {
      return instant;
    }
  }
  throw new RangeError('Missing local time');
}

function signed(minutes) {
  const n = Math.abs(minutes);
  return (
    (minutes < 0 ? '-' : '+') +
    String(Math.floor(n / 60)).padStart(2, '0') +
    String(n % 60).padStart(2, '0')
  );
}
function change(at, from, to) {
  const type = from < to ? 'DAYLIGHT' : 'STANDARD';
  return [
    'BEGIN:' + type,
    'DTSTART:' + compact(at + from * minute),
    'TZOFFSETFROM:' + signed(from),
    'TZOFFSETTO:' + signed(to),
    'END:' + type,
  ];
}
function transition(low, high, offset, from) {
  while (high - low > minute) {
    const mid = low + Math.floor((high - low) / (2 * minute)) * minute;
    if (offset(mid) === from) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return high;
}

// Include the offset before the event, then all transitions through the last repeat.
// Each DTSTART is the local time just before the offset changes (RFC 5545 §3.6.5).
export function timezone(zone, offset, start, end) {
  const first = start - 370 * dayMs;
  const lines = ['BEGIN:VTIMEZONE', 'TZID:' + zone];
  let from = offset(first);
  const changes = [];
  for (let t = first; t <= end + dayMs; t += dayMs) {
    const to = offset(t);
    if (to !== from) {
      changes.push(...change(transition(t - dayMs, t, offset, from), from, to));
      from = to;
    }
  }
  if (!changes.length) {
    changes.push(...change(first, from, from));
  }
  return [...lines, ...changes, 'END:VTIMEZONE'];
}
