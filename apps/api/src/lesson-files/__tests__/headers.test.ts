import { describe, expect, it } from 'vitest';
import { lessonFileHeaders } from '../headers.js';
import { PDF_TYPE, SLIDES_TYPE, WORD_TYPE } from './file-bytes.js';

const of = (fileName: string, contentType: string = PDF_TYPE, download = false) =>
  lessonFileHeaders({ fileName, contentType: contentType as typeof PDF_TYPE }, download);
const disposition = (...given: Parameters<typeof of>) => of(...given)['Content-Disposition'];

describe('the headers of a lesson file', () => {
  it('shows a PDF in the browser, and saves it when asked or when it is another type', () => {
    expect(disposition('a.pdf')).toMatch(/^inline; /);
    expect(disposition('a.pdf', PDF_TYPE, true)).toMatch(/^attachment; /);
    expect(disposition('a.docx', WORD_TYPE)).toMatch(/^attachment; /);
    expect(disposition('a.pptx', SLIDES_TYPE)).toMatch(/^attachment; /);
  });

  it('writes a name so that it can never end the header or add to it', () => {
    expect(disposition('a"; filename="b.pdf')).toBe(
      `inline; filename="a__ filename__b.pdf"; filename*=UTF-8''a%22%3B%20filename%3D%22b.pdf`,
    );
    expect(disposition('a\r\nX: 1.pdf')).toBe(
      `inline; filename="a__X_ 1.pdf"; filename*=UTF-8''a%0D%0AX%3A%201.pdf`,
    );
    expect(disposition("Größe (1)'s.pdf")).toBe(
      `inline; filename="Gr__e (1)_s.pdf"; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%281%29%27s.pdf`,
    );
    expect(disposition('half \ud83d.pdf')).toContain("UTF-8''half%20%EF%BF%BD.pdf");
  });

  it('ends the name as the file is, whatever it was called', () => {
    expect(disposition('setup.exe')).toContain('filename="setup.exe.pdf"');
    expect(disposition('Rules.PDF')).toContain('filename="Rules.PDF"');
    expect(disposition('Rules', WORD_TYPE)).toContain('filename="Rules.docx"');
  });

  it('lets nothing run, and nobody but this LMS show it', () => {
    const headers = of('a.pdf');
    expect(headers).toMatchObject({
      'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    const policy = headers['Content-Security-Policy'];
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).not.toContain('script-src');
  });
});
