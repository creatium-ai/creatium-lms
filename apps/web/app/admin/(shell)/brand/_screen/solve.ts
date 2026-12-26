type Line = readonly number[];

const without = (line: Line, pivot: Line, at: number): number[] => {
  const share = (line[at] ?? 0) / (pivot[at] ?? 1);
  return line.map((value, column) => value - share * (pivot[column] ?? 0));
};

/** The numbers that solve as many lines as there are unknowns: each line times them is its result. */
export function solve(lines: readonly Line[], results: Line): number[] {
  let all = lines.map((line, at) => [...line, results[at] ?? 0]);
  for (let at = 0; at < all.length; at += 1) {
    // The largest one first: dividing by a number near zero would lose what is exact.
    const [pivot = [], ...rest] = all
      .slice(at)
      .sort((a, b) => Math.abs(b[at] ?? 0) - Math.abs(a[at] ?? 0));
    const done = all.slice(0, at).map((line) => without(line, pivot, at));
    all = [...done, pivot, ...rest.map((line) => without(line, pivot, at))];
  }
  return all.map((line, at) => (line[all.length] ?? 0) / (line[at] ?? 1));
}
