import type { CertificateDetails } from '@open-lms/contracts';
import { center, measure, wrap, type Doc, type Line } from './lines.js';
import { tokens as t } from './theme.js';

export interface PrintBrand {
  /** The verified company color on a light ground. */
  primary?: string;
  /** Already resolved and validated local PNG or JPEG bytes. Never a path or URL. */
  logo?: Buffer;
}

const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const { space, weight, type } = t;
const inset = space.lg;
const maxLogo = t.controlHeight.lg;
const sealSize = t.controlHeight.sm;

function frame(doc: Doc) {
  doc.rect(0, 0, doc.page.width, doc.page.height).fill(t.surface.white);
  for (const [gap, color] of [
    [inset, t.gold[400]],
    [inset + space.xs, t.gold[200]],
  ] as const) {
    doc
      .rect(gap, gap, doc.page.width - gap * 2, doc.page.height - gap * 2)
      .lineWidth(t.borderWidth.default)
      .stroke(color);
  }
}

function seal(doc: Doc, top: number, color: string) {
  const x = doc.page.width / 2;
  const y = top + sealSize;
  for (let i = 0; i < 18; i++) {
    doc
      .save()
      .rotate(i * 10, { origin: [x, y] })
      .ellipse(x, y, sealSize, sealSize * 0.58)
      .lineWidth(t.borderWidth.default / 2)
      .stroke(t.gold[500])
      .restore();
  }
  doc.circle(x, y, sealSize / 2).fill(color);
  doc
    .moveTo(x - space.xs, y)
    .lineTo(x - space.xxs / 2, y + space.xxs)
    .lineTo(x + space.xs, y - space.xxs)
    .lineWidth(t.borderWidth.selected)
    .stroke(t.text.onAction);
  return y + sealSize;
}

function textHeight(lines: Line[]) {
  return lines.reduce((total, line) => total + line.height, 0);
}

function layout(doc: Doc, award: CertificateDetails, logo: boolean) {
  const available = doc.page.width - 4 * inset;
  const heading = measure(doc, 'CERTIFICATE OF COMPLETION', type.label, weight.medium);
  const completed = measure(doc, 'completed the course', type.body, weight.regular);
  const fixed = sealSize * 2 + heading.height + completed.height + (logo ? maxLogo + space.xs : 0);
  for (let size: number = type.display; size >= type.bodySm; size -= t.borderWidth.default) {
    const company = wrap(
      doc,
      award.company,
      Math.min(type.sectionHeader, size),
      weight.medium,
      available,
    );
    const name = wrap(doc, award.recipient, size, weight.medium, available);
    const course = wrap(
      doc,
      award.course,
      Math.min(type.sectionTitle, size),
      weight.medium,
      available,
    );
    const total =
      fixed + textHeight([...company, ...name, ...course]) + space.sm * 6 + space.xl * 2;
    if (total <= doc.page.height - 4 * inset) {
      return { company, name, course, heading, completed, top: (doc.page.height - total) / 2 };
    }
  }
  throw new Error('The full certificate does not fit on one page.');
}

/** Preserve logical names, including RTL text and long names wrapped over several lines. */
function readingOrder(doc: Doc) {
  const parts: PDFKit.PDFStructureElement[] = [];
  function add(tag: 'H1' | 'P', actual: string, draw: () => number) {
    const content = doc.markStructureContent(tag);
    const bottom = draw();
    doc.endMarkedContent();
    parts.push(doc.struct(tag, { actual }, content));
    return bottom;
  }
  return {
    add,
    finish: () => doc.addStructure(doc.struct('Document', {}, parts)),
  };
}

function dates(
  doc: Doc,
  award: CertificateDetails,
  top: number,
  order: ReturnType<typeof readingOrder>,
) {
  const x = doc.page.width / 2;
  const span = space.xl * 6;
  doc.markContent('Artifact');
  doc
    .moveTo(x - span, top)
    .lineTo(x + span, top)
    .lineWidth(t.borderWidth.default)
    .stroke(t.gold[400]);
  doc.endMarkedContent();
  const items = [
    ['Completed', award.completedOn],
    ['Expiration', award.expiresOn],
  ] as const;
  items.forEach(([name, day], i) => {
    const middle = x + ((i === 0 ? -1 : 1) * span) / 2;
    const label = measure(doc, name, type.label, weight.regular);
    const value = day ? date.format(new Date(day)) : 'Never';
    order.add('P', `${name} ${value}`, () => {
      const y = center(doc, label, top + space.sm, t.text.secondary, middle);
      return center(
        doc,
        measure(doc, value, type.body, weight.medium),
        y + space.xxs,
        t.text.primary,
        middle,
      );
    });
  });
}

function rows(doc: Doc, lines: Line[], top: number, color: string) {
  return lines.reduce((y, line) => center(doc, line, y, color), top);
}

function background(doc: Doc, top: number, brand?: PrintBrand) {
  doc.markContent('Artifact');
  frame(doc);
  let y = top;
  if (brand?.logo) {
    const width = space.xl * 6;
    doc.image(brand.logo, (doc.page.width - width) / 2, y, {
      fit: [width, maxLogo],
      align: 'center',
      valign: 'center',
    });
    y += maxLogo + space.xs;
  }
  doc.endMarkedContent();
  return y;
}

export function drawCertificate(doc: Doc, award: CertificateDetails, brand?: PrintBrand) {
  const primary = brand?.primary;
  const color = primary && /^#[0-9a-f]{6}$/i.test(primary) ? primary : t.surface.action;
  const plan = layout(doc, award, Boolean(brand?.logo));
  const order = readingOrder(doc);
  let y = background(doc, plan.top, brand);
  y = order.add('P', award.company, () => rows(doc, plan.company, y, t.text.primary));
  doc.markContent('Artifact');
  y = seal(doc, y + space.sm, color);
  doc.endMarkedContent();
  y = order.add('H1', 'Certificate of completion', () =>
    center(doc, plan.heading, y + space.sm, t.text.primary),
  );
  y = order.add('P', award.recipient, () => rows(doc, plan.name, y + space.sm, color));
  y = order.add('P', 'completed the course', () =>
    center(doc, plan.completed, y + space.sm, t.text.secondary),
  );
  y = order.add('P', award.course, () => rows(doc, plan.course, y + space.sm, t.text.primary));
  dates(doc, award, y + space.sm, order);
  order.finish();
}
