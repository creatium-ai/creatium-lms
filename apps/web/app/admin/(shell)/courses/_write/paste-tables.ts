import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '@open-lms/contracts';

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

/** A line for each row, for a table that cannot be one here. No words are lost. */
function asLines(table: HTMLTableElement): void {
  const lines = [...table.rows].map((row) => {
    const line = table.ownerDocument.createElement('p');
    line.textContent = [...row.cells].map((cell) => cell.textContent.trim()).join(' | ');
    return line;
  });
  table.replaceWith(...lines);
}

function evenOut(table: HTMLTableElement): void {
  const grid = gridOf(table);
  const width = Math.max(0, ...grid.map((line) => line.length));
  if (grid.length > MAX_TABLE_ROWS || width > MAX_TABLE_COLUMNS) {
    asLines(table);
    return;
  }
  grid.forEach((line, at) => {
    const places = Array.from({ length: width }, (_, place) => {
      const cell = line[place] ?? table.ownerDocument.createElement('td');
      cell.removeAttribute('colspan');
      cell.removeAttribute('rowspan');
      return cell;
    });
    table.rows[at]?.replaceChildren(...places);
  });
}

/** Tables as a page can have them: even, of a size it takes, and not one in another. */
export function plainTables(body: HTMLElement): void {
  body.querySelectorAll<HTMLTableElement>('table table').forEach(asLines);
  body.querySelectorAll<HTMLTableElement>('table').forEach(evenOut);
}
