// A PDF a browser can show, made by hand: one page with a heading and some lines.
const TOP = 740;
const LINE_HEIGHT = 26;

const line = (text: string, size: number, y: number): string =>
  `BT /F1 ${size} Tf 72 ${y} Td (${text.replace(/[()\\]/g, '')}) Tj ET`;

export function aPdf(title: string, lines: readonly string[] = []): Buffer {
  const drawn = [
    line(title, 24, TOP),
    ...lines.map((text, at) => line(text, 13, TOP - (at + 2) * LINE_HEIGHT)),
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let file = '%PDF-1.4\n';
  const places = objects.map((object, at) => {
    const place = file.length;
    file += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, '0')} 00000 n \n`;
  });
  const list = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.join('')}`;
  const end = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`;
  return Buffer.from(file + list + end, 'latin1');
}
