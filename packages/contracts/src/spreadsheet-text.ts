// Where a spreadsheet may take text for a formula: at the start of a cell, and after anything
// that could end one, since some read `;` or a tab as the comma. The full-width forms count too.
// The blanks stop at a tab or line break, so a long run of those is read only once.
const FORMULA_START = /(^|[;,"\t\r\n])([^\S\t\r\n]*)(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/g;

/**
 * What to write into a cell of a file, so that no spreadsheet runs it: an apostrophe goes before
 * what could run as a formula, and it stays text. Every CSV file of the LMS goes through this.
 */
export const spreadsheetText = (text: string): string => text.replaceAll(FORMULA_START, "$1$2'");

const APOSTROPHE = /(^|[;,"\t\r\n])([^\S\t\r\n]*)'(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/g;

/**
 * The text of a cell that `spreadsheetText` wrote, so that a file of the LMS can be used again. Any
 * other apostrophe stays. One typed at just such a place looks the same, and goes too.
 */
export const textOfCell = (cell: string): string => cell.replaceAll(APOSTROPHE, '$1$2');
