/** The first two chart colours of a brand, after they are made dark enough to read. */
interface BrandLines {
  brand: string;
  colours: readonly [string, string];
}

export const GOLD_TWICE = ['#7F5E19', '#7F5E19'] as const;
/** Two golds that are not the same and still look it. */
export const NEAR_GOLDS = ['#855E15', '#7F5E19'] as const;

export const ALIKE: readonly BrandLines[] = [
  { brand: 'gold twice', colours: GOLD_TWICE },
  { brand: 'gold, and Maker gold', colours: NEAR_GOLDS },
  { brand: 'red', colours: ['#C3102D', '#C3102D'] },
  { brand: 'gray', colours: ['#646464', '#636363'] },
  { brand: 'yellow', colours: ['#706500', '#746800'] },
  { brand: 'dark red and orange', colours: ['#7A1F2B', '#AF3B0B'] },
];

export const APART: readonly BrandLines[] = [
  { brand: 'Maker', colours: ['#10515A', '#A9803E'] },
  { brand: 'gold and teal', colours: ['#7F5E19', '#10515A'] },
  { brand: 'blue and pink', colours: ['#00678E', '#BE0071'] },
];
