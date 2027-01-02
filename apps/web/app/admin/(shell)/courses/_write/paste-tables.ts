import { isEven, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '@open-lms/contracts';

const spanOf = (cell: Element, name: 'colspan' | 'rowspan', most: number): number =>
  Math.min(most, Math.max(1, Number(cell.getAttribute(name)) || 1));

/** Each cell in its place, with nothing where one cell reached over more places than one. */
function gridOf(table: HTMLTableElement): (Element | undefined)[][] {
  const grid: (Element | undefined)[][] = [];
  const taken = new Set<string>();
  [...table.rows].forEach((row, at) => {
    const line: (Element | undefined)[] = [];
    grid.push(line);
    for (const cell of row.cells) {
      while (taken.has(`${at}:${line.length}`)) {
        line.push(undefined);
      }
      const [wide, high] = [spanOf(cell, 'colspan', 100), spanOf(cell, 'rowspan', 100)];
      const from = line.length;
      line.push(cell, ...Array.from({ length: wide - 1 }, () => undefined));
      for (let down = 1; down < high; down += 1) {
        for (let along = from; along < from + wide; along += 1) {
          taken.add(`${at + down}:${along}`);
        }
      }
    }
  });
  return grid;
}

const BLOCKS = 'p, div, ul, ol, table, h1, h2, h3, h4, h5, h6, pre, blockquote';

// Equations and footnotes store their content in attributes, leaving textContent empty.
const hasContent = (line: Element) =>
  line.textContent.trim() || line.querySelector('br, span[data-tex], sup[data-note]');

function appendRow(body: DocumentFragment, row: HTMLTableRowElement): void {
  let line = row.ownerDocument.createElement('p');
  for (const cell of row.cells) {
    if (cell.querySelector(BLOCKS)) {
      if (line.hasChildNodes()) {
        body.append(line);
        line = row.ownerDocument.createElement('p');
      }
      body.append(...cell.childNodes);
    } else if (hasContent(cell)) {
      line.append(...(line.hasChildNodes() ? [' | '] : []), ...cell.childNodes);
    }
  }
  if (line.hasChildNodes()) {
    body.append(line);
  }
}

/** Keep existing blocks and inline marks when removing a layout or oversized table. */
function unwrap(table: HTMLTableElement): void {
  const body = table.ownerDocument.createDocumentFragment();
  if (table.caption) {
    const caption = table.ownerDocument.createElement('p');
    caption.append(...table.caption.childNodes);
    body.append(caption);
  }
  for (const row of table.rows) {
    appendRow(body, row);
  }
  table.replaceWith(body);
}

const sideOf = (part: Element): string =>
  (part as HTMLElement).style.textAlign || (part.getAttribute('align') ?? '');

/** The page model allows paragraphs in cells. Keep inline marks and links in each line. */
function paragraphsIn(cell: Element): void {
  if (!cell.querySelector(BLOCKS)) {
    return;
  }
  const body = cell.ownerDocument.createDocumentFragment();
  let line = cell.ownerDocument.createElement('p');
  function flush(side = '') {
    if (hasContent(line)) {
      body.append(line);
      line = cell.ownerDocument.createElement('p');
    }
    line.style.textAlign = side;
  }
  function collect(parent: Element) {
    for (const part of [...parent.childNodes]) {
      if (part instanceof Element && part.matches(BLOCKS + ', li')) {
        flush(sideOf(part));
        collect(part);
        flush();
      } else {
        line.append(part);
      }
    }
  }
  collect(cell);
  flush();
  cell.replaceChildren(body);
}

// A clipboard marker alone cannot guarantee that the cells fill the table exactly once.
function validSpans(table: HTMLTableElement): boolean {
  const span = (value: string | null) => {
    const size = value ?? '1';
    return /^[1-9]\d*$/.test(size) ? Number(size) : NaN;
  };
  return isEven({
    type: 'table',
    content: [...table.rows].map((row) => ({
      type: 'tableRow',
      content: [...row.cells].map((cell) => ({
        type: 'tableCell',
        attrs: {
          colspan: span(cell.getAttribute('colspan')),
          rowspan: span(cell.getAttribute('rowspan')),
        },
        content: [],
      })),
    })),
  });
}

function evenOut(table: HTMLTableElement, fromEditor: boolean): boolean {
  if (table.rows.length > MAX_TABLE_ROWS) {
    unwrap(table);
    return true;
  }
  const grid = gridOf(table);
  const width = Math.max(0, ...grid.map((line) => line.length));
  if (fromEditor && width > 0 && width <= MAX_TABLE_COLUMNS && validSpans(table)) {
    return false;
  }
  if (width > MAX_TABLE_COLUMNS || (width <= 1 && grid.length <= 1)) {
    unwrap(table);
    return width > MAX_TABLE_COLUMNS;
  }
  grid.forEach((line, at) => {
    const places = Array.from({ length: width }, (_, place) => {
      const cell = line[place] ?? table.ownerDocument.createElement('td');
      paragraphsIn(cell);
      cell.removeAttribute('colspan');
      cell.removeAttribute('rowspan');
      return cell;
    });
    table.rows[at]?.replaceChildren(...places);
  });
  return false;
}

/** Layout tables are containers, so lift their contents before checking inner tables. */
export function plainTables(body: HTMLElement): boolean {
  let converted = false;
  const fromEditor = !!body.querySelector('[data-pm-slice]');
  const nested = new Set(body.querySelectorAll('table table'));
  for (const table of body.querySelectorAll<HTMLTableElement>('table')) {
    if (nested.has(table) || table.querySelector('table')) {
      unwrap(table);
      converted = true;
    } else if (evenOut(table, fromEditor)) {
      converted = true;
    }
  }
  return converted;
}
