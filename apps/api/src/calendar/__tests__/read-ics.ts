/** A reader of .ics files made from RFC 5545 alone: it shares nothing with the writer. */
interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
}

export interface Entry {
  uid: string;
  start: string;
  end: string;
  title: string;
  description?: string;
  url?: string;
  place?: string;
  /** Its number of changes. */
  revision?: string;
  /** Every property it has, in order. */
  names: string[];
}

const MOST_OCTETS = 75;
const LINE = /^([A-Z0-9-]+)((?:;[A-Z0-9-]+=[^:;,"]*)*):(.*)$/su;
const UNESCAPED: Record<string, string> = { n: '\n', N: '\n', '\\': '\\', ',': ',', ';': ';' };

function physicalLines(file: string): string[] {
  if (!file.endsWith('\r\n')) {
    throw new Error('the last line has no end');
  }
  const lines = file.slice(0, -2).split('\r\n');
  for (const line of lines) {
    if (/[\r\n]/.test(line)) {
      throw new Error('a line break that is not CRLF');
    }
    if (new TextEncoder().encode(line).length > MOST_OCTETS) {
      throw new Error(`a line of more than ${MOST_OCTETS} octets`);
    }
  }
  return lines;
}

const unfolded = (lines: string[]): string[] =>
  lines.reduce<string[]>((whole, line) => {
    if (/^[ \t]/.test(line)) {
      whole.push(`${whole.pop() ?? ''}${line.slice(1)}`);
    } else {
      whole.push(line);
    }
    return whole;
  }, []);

function toLine(text: string): Line {
  const [, name, params, value] = LINE.exec(text) ?? [];
  if (name === undefined) {
    throw new Error(`not a content line: ${text}`);
  }
  const pairs = params.split(';').slice(1);
  return {
    name,
    value,
    params: Object.fromEntries(pairs.map((pair) => pair.split('=') as [string, string])),
  };
}

function textOf(value: string): string {
  if (/(?<!\\)(?:\\\\)*[,;]/.test(value)) {
    throw new Error(`a comma or semicolon that is not escaped: ${value}`);
  }
  return value.replaceAll(/\\(.)/gsu, (_whole, one: string) => {
    const plain = UNESCAPED[one];
    if (plain === undefined) {
      throw new Error(`an escape that does not exist: ${one}`);
    }
    return plain;
  });
}

function toEntry(lines: Line[]): Entry {
  const only = (name: string, required = true): Line | undefined => {
    const found = lines.filter((line) => line.name === name);
    if (found.length > 1 || (required && found.length === 0)) {
      throw new Error(`${found.length} of ${name}`);
    }
    return found[0];
  };
  const time = (name: string): string => {
    const line = only(name);
    const meant = line?.params.VALUE === 'DATE' ? /^\d{8}$/ : /^\d{8}T\d{6}Z$/;
    if (!line || !meant.test(line.value)) {
      throw new Error(`${name} is neither a day nor a moment`);
    }
    return line.value;
  };
  const description = only('DESCRIPTION', false);
  const url = only('URL', false);
  const place = only('LOCATION', false);
  const revision = only('SEQUENCE', false);
  if (!/^\d{8}T\d{6}Z$/.test(only('DTSTAMP')?.value ?? '')) {
    throw new Error('DTSTAMP is not a time in UTC');
  }
  return {
    uid: only('UID')!.value,
    start: time('DTSTART'),
    end: time('DTEND'),
    title: textOf(only('SUMMARY')!.value),
    ...(description && { description: textOf(description.value) }),
    ...(url && { url: url.value }),
    ...(place && { place: textOf(place.value) }),
    ...(revision && { revision: revision.value }),
    names: lines.map(({ name }) => name),
  };
}

export interface ReadCalendar {
  /** The properties of the calendar itself. */
  about: Record<string, string>;
  entries: Entry[];
}

interface Component {
  name: string;
  lines: Line[];
  parts: Component[];
}

/** What is between `BEGIN` and its own `END`, with what is inside it. */
function componentAt(lines: Iterator<Line>, name: string): Component {
  const found: Component = { name, lines: [], parts: [] };
  for (let next = lines.next(); !next.done; next = lines.next()) {
    const line = next.value;
    if (line.name === 'END') {
      if (line.value !== name) {
        throw new Error(`${line.value} ends inside ${name}`);
      }
      return found;
    }
    if (line.name === 'BEGIN') {
      found.parts.push(componentAt(lines, line.value));
    } else {
      found.lines.push(line);
    }
  }
  throw new Error(`${name} has no end`);
}

function wholeCalendar(file: string): Component {
  const lines = unfolded(physicalLines(file)).map(toLine).values();
  const first = lines.next().value;
  if (first?.name !== 'BEGIN' || first.value !== 'VCALENDAR') {
    throw new Error('it does not begin as a calendar');
  }
  const calendar = componentAt(lines, first.value);
  if (!lines.next().done) {
    throw new Error('something after the end of the calendar');
  }
  return calendar;
}

/** Throws at whatever a strict calendar app could refuse. */
export function readIcs(file: string): ReadCalendar {
  const { lines, parts } = wholeCalendar(file);
  const about = Object.fromEntries(lines.map(({ name, value }) => [name, textOf(value)]));
  if (about.VERSION !== '2.0' || !about.PRODID || parts.length === 0) {
    throw new Error('a calendar without its version, its maker or anything in it');
  }
  const events = parts.filter(({ name }) => name === 'VEVENT');
  return { about, entries: events.map((event) => toEntry(event.lines)) };
}
