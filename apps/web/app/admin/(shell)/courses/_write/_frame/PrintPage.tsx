'use client';

import type { Editor } from '@tiptap/core';
import { useEffect, useMemo, type JSX } from 'react';
import { printLayout } from './print-layout';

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
  [data-lesson-sheet] .ProseMirror { min-height: 0; caret-color: transparent !important; }
  /* The line to go on writing after a package or a picture would get a page of its own. */
  [data-lesson-sheet] .ProseMirror > p:last-child:has(> .ProseMirror-trailingBreak:only-child) {
    display: none !important;
  }
  /* So would the space under the last block, on a page that is just full. What is in it keeps its own. */
  [data-lesson-sheet] .ProseMirror > :last-child,
  [data-lesson-sheet] .ProseMirror > :last-child > :last-child,
  [data-lesson-sheet] .ProseMirror:has(> p:last-child > .ProseMirror-trailingBreak:only-child) > :nth-last-child(2),
  [data-lesson-sheet] .ProseMirror:has(> p:last-child > .ProseMirror-trailingBreak:only-child) > :nth-last-child(2) > :last-child {
    margin-bottom: 0 !important;
  }
  [data-lesson-sheet] .ProseMirror-gapcursor { display: none !important; }
  [data-lesson-sheet] aside::before { display: none !important; }
  [data-lesson-sheet] aside { padding-inline-start: 20px !important; }
  [data-lesson-sheet] [data-print-notes] {
    display: block !important;
    list-style: decimal;
    clear: both;
    overflow-wrap: anywhere;
  }
  [data-lesson-sheet] .ProseMirror > .is-here { padding-inline-start: 0 !important; }
  [data-lesson-sheet] .ProseMirror * { outline: none !important; }
  [data-lesson-sheet] :is(.is-found, .is-now, .selectedCell) { background: none !important; }
  [data-lesson-sheet] .tableWrapper {
    border: none !important;
    overflow: visible !important;
    mask: none !important;
    margin-bottom: 1em !important;
  }
  [data-lesson-sheet] table:has(+ [data-print-table]) { display: none !important; }
  [data-lesson-sheet] [data-print-table] { display: table !important; }
  [data-lesson-sheet] thead { display: table-header-group; break-inside: avoid; }
  [data-lesson-sheet] table {
    table-layout: fixed;
    width: 100% !important;
    min-width: 0 !important;
    border-collapse: separate !important;
    border-spacing: 0;
  }
  [data-lesson-sheet] col { min-width: 0 !important; }
  [data-lesson-sheet] table > :not(thead + tbody) > tr:first-child > * { border-top: 1px solid #ccc; }
  [data-lesson-sheet] tr > :first-child { border-inline-start: 1px solid #ccc; }
  [data-lesson-sheet] tr > :last-child { border-inline-end: 1px solid #ccc; }
  [data-lesson-sheet] :is(thead, tbody) tr:last-child > * { border-bottom: 1px solid #ccc !important; }
  [data-lesson-sheet] :is(th, td) {
    padding: 4pt !important;
    min-width: 0 !important;
    overflow-wrap: anywhere !important;
  }
  [data-lesson-sheet] > [data-print-book] ~ * { display: none !important; }
}`;

function printing(editor: Editor, title: string) {
  let previous: string | undefined;
  let restore: (() => void) | undefined;
  const before = () => {
    previous ??= document.title;
    document.title = title.trim() || previous;
    restore ??= printLayout(editor);
  };
  const after = () => {
    if (previous !== undefined) {
      document.title = previous;
      previous = undefined;
    }
    restore?.();
    restore = undefined;
  };
  const printPage = () => {
    before();
    try {
      window.print();
    } finally {
      after();
    }
  };
  return { before, after, printPage };
}

export function usePrint(editor: Editor, title: string) {
  const { before, after, printPage } = useMemo(() => printing(editor, title), [editor, title]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) {
        return;
      }
      if (event.key.toLowerCase() === 'p') {
        event.preventDefault();
        printPage();
      }
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    document.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      document.removeEventListener('keydown', press);
      after();
    };
  }, [before, after, printPage]);
  return printPage;
}

export function PrintPage(): JSX.Element {
  return <style data-page-print>{print}</style>;
}
