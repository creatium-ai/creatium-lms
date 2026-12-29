import type { Editor } from '@tiptap/core';

const HTML = 'text/html';
const TEXT = 'text/plain';

// Never cut or replace different words after a browser permission prompt.
function unchanged(editor: Editor, { doc, selection }: Editor['state']) {
  return (
    !editor.isDestroyed &&
    editor.isEditable &&
    editor.state.doc === doc &&
    editor.state.selection.eq(selection)
  );
}

export async function copy(editor: Editor, cut: boolean) {
  const before = editor.state;
  if (before.selection.empty || (cut && !editor.isEditable)) {
    return;
  }
  const { dom, text } = editor.view.serializeForClipboard(before.selection.content());
  if (navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
    const item = new ClipboardItem({
      [HTML]: new Blob([dom.innerHTML], { type: HTML }),
      [TEXT]: new Blob([text], { type: TEXT }),
    });
    await navigator.clipboard.write([item]);
  } else {
    await navigator.clipboard.writeText(text);
  }
  if (cut && unchanged(editor, before)) {
    editor.commands.deleteSelection();
  }
}

async function read(plain: boolean) {
  const clipboard = navigator.clipboard;
  if (!clipboard.read || (plain && typeof clipboard.readText === 'function')) {
    return { type: TEXT, value: await clipboard.readText() };
  }
  const items = await clipboard.read();
  for (const type of plain ? [TEXT] : [HTML, TEXT, 'image/png']) {
    const item = items.find((entry) => entry.types.includes(type));
    if (item) {
      const blob = await item.getType(type);
      return { type, value: type.startsWith('image/') ? blob : await blob.text() };
    }
  }
  return null;
}

function pasteEvent(type: string, value: string | Blob) {
  const data = new DataTransfer();
  if (typeof value === 'string') {
    data.setData(type, value);
  } else {
    data.items.add(new File([value], 'picture.png', { type }));
  }
  return new ClipboardEvent('paste', { clipboardData: data });
}

export async function paste(editor: Editor, plain: boolean) {
  if (!editor.isEditable) {
    return;
  }
  const before = editor.state;
  const data = await read(plain);
  if (!data || !unchanged(editor, before)) {
    return;
  }
  // Run the same transforms, picture handling and table limits as keyboard paste.
  const { type, value } = data;
  const event = pasteEvent(type, value);
  if (type === HTML && typeof value === 'string') {
    editor.view.pasteHTML(value, event);
  } else {
    editor.view.pasteText(typeof value === 'string' ? value : '', event);
  }
}
