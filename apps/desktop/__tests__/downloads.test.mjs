import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { handleDownloads, suggestedName } from '../downloads.mjs';

const origin = 'https://learn.example';
const other = 'https://files.example';
const file = origin + '/lesson';

function windowStub(address = origin, session = new EventEmitter()) {
  const page = Object.assign(new EventEmitter(), { session, mainFrame: { origin: address } });
  const win = { webContents: page, isDestroyed: () => false };
  const messages = [];
  const names = [];
  const dialog = {
    showMessageBox: (_win, options) => messages.push(options.message),
    showSaveDialogSync: (_win, options) => {
      names.push(options.defaultPath);
      return 'chosen.csv';
    },
  };
  handleDownloads(win, address, dialog);
  /** @param {{mainFrame: {origin: string}}} [sender] */
  function start(overrides, sender = page) {
    const item = Object.assign(new EventEmitter(), {
      getFilename: () => 'export.csv',
      getInitiatorOrigin: () => origin,
      getURL: () => file,
      getURLChain: () => [file],
      hasUserGesture: () => true,
      setSavePath: (value) => (item.path = value),
      cancel: () => item.emit('done', {}, 'cancelled'),
      ...overrides,
    });
    const event = { preventDefault: () => (item.stopped = true) };
    session.emit('will-download', event, item, sender);
    return item;
  }
  return { win, page, dialog, names, messages, start };
}

test('suggests a single, visible file name with a portable length and extension', () => {
  assert.equal(suggestedName('C:\\files\\..\\Lesson 1.pdf'), 'Lesson 1.pdf');
  assert.equal(suggestedName('../../.notes.csv. '), 'notes.csv');
  assert.equal(suggestedName('résumé.zip'), 'résumé.zip');
  assert.equal(suggestedName('...'), 'download');
  assert.equal(suggestedName('NUL.txt'), 'download.txt');
  assert.equal(suggestedName('com1 .csv'), 'download.csv');
  assert.equal(suggestedName('lesson.pdf.LNK '), 'download.bin');
  assert.equal(suggestedName('notes.exe'), 'download.bin');
  assert.doesNotMatch(suggestedName('a\0b:\r\n<>*|"?\u202e.txt'), /[^\w.-]/u);
  const long = suggestedName('a'.repeat(500) + '.ics');
  assert.ok(long.length < 200 && long.endsWith('.ics'));
});

test('only user actions in the LMS window can start a save', () => {
  const { page, start, names, messages } = windowStub();
  assert.ok(start({ hasUserGesture: () => false }).stopped);
  assert.match(messages.pop(), /Start the download/);
  assert.ok(start({}, { ...page }).stopped);
  assert.ok(start({}, null).stopped);
  assert.deepEqual(messages, []);
  assert.deepEqual(names, []);
  assert.ok(windowStub(null).start().stopped);
});

test('checks the current page, initiator, every redirect and final file origin', () => {
  const { page, start, messages, names } = windowStub();
  for (const overrides of [
    { getInitiatorOrigin: () => other },
    { getInitiatorOrigin: () => '' },
    { getURLChain: () => [file, other, file] },
    { getURL: () => other + '/lesson' },
    { getURL: () => 'blob:' + other + '/id' },
    { getURL: () => 'blob:null/id' },
    { getURL: () => 'data:text/plain,example' },
    { getURL: () => 'file:///lesson' },
  ]) {
    assert.ok(start(overrides).stopped);
    assert.match(messages.pop(), /this LMS/);
  }
  page.mainFrame.origin = other;
  assert.ok(start().stopped);
  assert.match(messages.pop(), /this LMS/);
  assert.deepEqual(names, []);
});

test('saves one file at a time per window, including LMS blobs and redirects', () => {
  const { start, names, messages } = windowStub();
  const blob = 'blob:' + origin + '/id';
  const first = start({ getURL: () => blob, getURLChain: () => [blob] });
  assert.equal(first.path, 'chosen.csv');
  assert.ok(start().stopped);
  assert.deepEqual(names, ['export.csv']);
  assert.match(messages.pop(), /progress/);
  assert.equal(windowStub().start().path, 'chosen.csv');
  first.emit('done', {}, 'completed');
  assert.equal(start({ getURLChain: () => [origin, file] }).path, 'chosen.csv');
  assert.deepEqual(messages, []);
});

test('canceling or failing to save releases the window for the next file', () => {
  const { start, dialog, messages } = windowStub();
  const save = dialog.showSaveDialogSync;
  dialog.showSaveDialogSync = () => undefined;
  assert.ok(start().stopped);
  assert.match(messages.pop(), /canceled/);
  dialog.showSaveDialogSync = save;
  assert.ok(
    start({
      setSavePath: () => {
        throw new Error();
      },
    }).stopped,
  );
  assert.match(messages.pop(), /Could not save/);
  start().emit('done', {}, 'interrupted');
  assert.match(messages.pop(), /Could not save/);
  start().emit('updated', {}, 'interrupted');
  assert.match(messages.pop(), /Could not save/);
  assert.equal(start().path, 'chosen.csv');
  assert.deepEqual(messages, []);
});

test('a reopened address uses its new window and one session listener', () => {
  const first = windowStub();
  first.win.isDestroyed = () => true;
  const second = windowStub(origin, first.page.session);
  assert.equal(first.page.session.listenerCount('will-download'), 1);
  assert.ok(first.start().stopped);
  assert.equal(second.start().path, 'chosen.csv');
  assert.deepEqual(first.names, []);
});

test('each lesson window saves files from its current host after a user action', () => {
  const { page, start, names, messages } = windowStub();
  const child = { mainFrame: { origin: other } };
  page.emit('did-create-window', { webContents: child, isDestroyed: () => false });
  const item = {
    getInitiatorOrigin: () => other,
    getURL: () => other + '/file',
    getURLChain: () => [other + '/file'],
  };
  assert.ok(start({ ...item, hasUserGesture: () => false }, child).stopped);
  assert.match(messages.pop(), /Start the download/);
  assert.ok(start({ ...item, getURLChain: () => [origin, other] }, child).stopped);
  assert.equal(start(item, child).path, 'chosen.csv');
  assert.equal(start().path, 'chosen.csv');
  assert.deepEqual(names, ['export.csv', 'export.csv']);
});
