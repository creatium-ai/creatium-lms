'use client';

import { useEffect, type JSX } from 'react';

// Release the fixed modal for pagination. Keep only the path from the modal to the sheet.
const print = `@media print {
  @page { margin: 19mm; }
  html, body, [data-lesson-print],
  [data-lesson-sheet] {
    position: static !important;
    display: block !important;
    height: auto !important;
    min-height: 0 !important;
    max-width: none !important;
    overflow: visible !important;
    margin: 0 !important;
    padding: 0 !important;
    border: none !important;
    background: white !important;
    zoom: 1 !important;
  }
  body > :not([data-lesson-print]),
  [data-lesson-print] > :not([data-lesson-print], [data-lesson-sheet]),
  [data-lesson-words] > :not([data-lesson-body]),
  [data-edit-controls], [data-print-name] > *, .ProseMirror button,
  .ProseMirror .column-resize-handle, .ProseMirror .is-empty::before {
    display: none !important;
  }
  [data-print-name]::before { content: attr(data-print-name); }
  [data-lesson-sheet] :is(figcaption, [data-type="detailsContent"]) { display: block !important; }
  [data-lesson-sheet] :is(h1, h2, h3, summary) { break-after: avoid; }
  [data-lesson-sheet] :is(figure, img, tr) { break-inside: avoid; }
  [data-lesson-sheet] img { max-height: 8in; object-fit: contain; }
  [data-lesson-sheet] a { text-decoration: underline; color: inherit; }
  [data-lesson-sheet] a[href]:not([href^="#"])::after { content: " (" attr(href) ")"; }
  [data-lesson-sheet] .ProseMirror { min-height: 0; }
  [data-lesson-sheet] .ProseMirror > .is-here { padding-inline-start: 0 !important; }
  [data-lesson-sheet] .ProseMirror * { outline: none !important; }
  [data-lesson-sheet] :is(.is-found, .is-now, .selectedCell) { background: none !important; }
  [data-lesson-sheet] .tableWrapper {
    overflow: visible !important;
    mask: none !important;
    margin-bottom: 1em !important;
  }
  [data-lesson-sheet] table { table-layout: fixed; width: 100% !important; min-width: 0 !important; }
  [data-lesson-sheet] col { width: auto !important; min-width: 0 !important; }
  [data-lesson-sheet] :is(th, td) {
    padding: 4pt !important;
    min-width: 0 !important;
    overflow-wrap: anywhere !important;
  }
}`;

export function PrintPage(): JSX.Element {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) {
        return;
      }
      if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        window.print();
      }
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);
  return <style data-page-print>{print}</style>;
}
