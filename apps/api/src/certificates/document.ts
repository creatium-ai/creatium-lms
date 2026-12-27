import type { CertificateDetails } from '@open-lms/contracts';
import { escapeHtml } from '../mail/escape.js';

const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const seal = `<svg aria-hidden="true" viewBox="-52 -52 104 104" stroke="#c59b49" fill="none">
  ${Array.from(
    { length: 18 },
    (_, i) => `<ellipse rx="50" ry="29" transform="rotate(${i * 10})"/>`,
  ).join('')}
  <circle r="25" fill="#10454b"/>
  <path d="M-11 0l7 7 15-15" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const style = `
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; margin: 0; }
  html { font-size: 16px; }
  body {
    width: 296mm; height: 209mm; padding: 9mm; margin: auto;
    text-align: center; color: #10454b; font: 1.2rem/1.4 Arial, sans-serif;
    -webkit-print-color-adjust: exact;
  }
  main {
    height: 100%; padding: 10mm 14mm;
    border: 1.5pt solid #d8ad59; outline: 0.75pt solid #e7ce9d; outline-offset: -3mm;
    display: flex; flex-direction: column; justify-content: safe center;
    overflow-wrap: anywhere;
    background: radial-gradient(ellipse at top left, #fcf6eb, transparent 46%),
                radial-gradient(ellipse at bottom right, #fcf6eb, transparent 46%);
  }
  main > * { flex: none; }
  .company { font-size: 1.6rem; font-weight: bold; }
  svg { display: block; width: 7.75rem; height: 7.75rem; margin: 1.4rem auto; }
  h1 { font-size: 1.1rem; letter-spacing: 0.16em; text-transform: uppercase; }
  /* For long names, scale the headline faster than the dates. */
  .name { font: clamp(24px, 8rem - 56px, 72px)/1.1 Georgia, serif; margin: 1.6rem 0 1rem; }
  .course { font-size: 2.1rem; line-height: 1.2; margin-top: 0.5rem; text-wrap: balance; }
  dl {
    display: flex; gap: 6rem; width: fit-content; margin: 2rem auto 0;
    padding: 1.5rem 3rem 0; border-top: 1px solid #d8ad59;
  }
  dt, .completed { font-size: 1.1rem; color: #555f61; }
  dd { font-size: 1.25rem; margin-top: 0.2rem; }
`;

/** No links or identifiers. Expiration is a date, never a permanent claim of validity. */
export function certificateDocument(details: CertificateDetails): string {
  const { company, recipient, course, completedOn, expiresOn } = details;
  const expiration = expiresOn ? date.format(new Date(expiresOn)) : 'Never';
  return `<!doctype html>
    <html lang="en"><head>
      <meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <title>Certificate of completion</title>
      <style>${style}</style>
    </head><body>
      <main>
        <p class="company" dir="auto">${escapeHtml(company)}</p>
        ${seal}
        <h1>Certificate of completion</h1>
        <p class="name" dir="auto">${escapeHtml(recipient)}</p>
        <p class="completed">completed the course</p>
        <p class="course" dir="auto">${escapeHtml(course)}</p>
        <dl>
          <div><dt>Completed</dt><dd>${date.format(new Date(completedOn))}</dd></div>
          <div><dt>Expiration</dt><dd>${expiration}</dd></div>
        </dl>
      </main>
    </body></html>`;
}
