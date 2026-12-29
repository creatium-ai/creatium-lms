'use client';
import type { ChoiceStart } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX } from 'react';
import { begin, poll } from './choice-actions';
import type { ToolChoice } from './load';

export interface Picked {
  choiceId: string;
  url: string;
  title: string;
}
interface Props {
  tools: readonly ToolChoice[];
  id: string | null;
  disabled?: boolean;
  onPick: (picked: Picked) => void;
}
const messages = {
  waiting: 'Choose content in the other window.',
  blocked: 'Allow pop-ups for this site, then try again.',
  detached: 'Waiting for your choice. If you closed the window, choose Cancel and try again.',
  closed: 'The window closed without a choice. You can try again.',
  empty: 'The tool returned without any content. Try choosing one item.',
  error: 'The tool reported a problem. Try again or paste a link.',
  expired: 'The time to choose content ran out. Please start again.',
  canceled: 'Selection canceled.',
  failed: 'We couldn’t get your choice. Try again or paste a link.',
  chosen: 'Content selected. Review it before saving.',
};
type State = keyof typeof messages;
const pause = () => new Promise((resolve) => setTimeout(resolve, 1000));

// Post from a fresh document so the editor keeps its own referrer policy throughout.
function post(popup: Window, start: ChoiceStart) {
  const doc = popup.document;
  const meta = doc.createElement('meta');
  meta.name = 'referrer';
  meta.content = 'strict-origin';
  doc.head.append(meta);
  const form = doc.createElement('form');
  form.method = 'post';
  form.action = start.startUrl;
  for (const [name, value] of Object.entries({ launch: start.launchId, key: start.startKey })) {
    const field = doc.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    form.append(field);
  }
  doc.body.append(form);
  form.submit();
}

async function waitForChoice(
  popup: Window,
  id: string,
  active: () => boolean,
  onPick: Props['onPick'],
  detached: () => void,
): Promise<State> {
  const start = await begin(id);
  if (!active() || popup.closed) {
    return 'closed';
  }
  if (!start) {
    return 'failed';
  }
  post(popup, start);
  return readResult(popup, start.launchId, active, onPick, detached);
}

async function readResult(
  popup: Window,
  choiceId: string,
  active: () => boolean,
  onPick: Props['onPick'],
  detached: () => void,
): Promise<State> {
  let failures = 0;
  while (failures < 4) {
    await pause();
    if (!active()) {
      return 'canceled';
    }
    // A provider's opener policy can sever the handle while the catalog is still open.
    if (popup.closed) {
      detached();
    }
    const result = await poll(choiceId).catch(() => null);
    if (!active()) {
      return 'canceled';
    }
    if (!result) {
      failures += 1;
      continue;
    }
    failures = 0;
    if (result.status === 'chosen') {
      onPick({ choiceId, title: result.title, url: result.url });
      return 'chosen';
    }
    if (result.status !== 'waiting') {
      return result.status;
    }
  }
  return 'failed';
}

function usePicker({ id, onPick }: Props & { id: string }) {
  const windowRef = useRef<Window | null>(null);
  const [state, setState] = useState<State>();
  const close = () => {
    windowRef.current?.close();
    windowRef.current = null;
  };
  useEffect(() => close, []);
  const choose = async () => {
    const popup = window.open('', '_blank');
    if (!popup) {
      setState('blocked');
      return;
    }
    popup.opener = null;
    windowRef.current = popup;
    setState('waiting');
    const active = () => windowRef.current === popup;
    const result = await waitForChoice(popup, id, active, onPick, () => setState('detached')).catch(
      () => 'failed' as const,
    );
    if (active()) {
      close();
      setState(result);
    }
  };
  const cancel = () => {
    close();
    setState('canceled');
  };
  return { state, cancel, choose };
}
function Picker(props: Props & { id: string }): JSX.Element {
  const { disabled } = props;
  const { state, cancel, choose } = usePicker(props);
  const waiting = state === 'waiting' || state === 'detached';
  return (
    <div>
      <Button
        type="button"
        size="lg"
        disabled={disabled}
        onClick={waiting ? cancel : () => void choose()}
      >
        {waiting ? 'Cancel selection' : 'Choose content'}
      </Button>
      <div role="status">{state && messages[state]}</div>
    </div>
  );
}

export function ChooseContent(props: Props): JSX.Element | null {
  const { id, tools } = props;
  return id && tools.some((tool) => tool.id === id && tool.canChoose) ? (
    <Picker key={id} {...props} id={id} />
  ) : null;
}
