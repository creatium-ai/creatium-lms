'use client';

import { styled } from '@mui/material/styles';
import { MAX_PAGE_TOPIC, type PageDoc, type PageDraft } from '@open-lms/contracts';
import { Button, Notice, TextField } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX } from 'react';
import { checkDrafting, requestDraft } from './pages-client';
import { line } from './templates';
import { WRITE_COPY as C } from './write-copy';
import { Panel, ring } from './write-styles';

const Form = styled(Panel)(({ theme }) => ({
  ...theme.typography.body,
  marginTop: theme.maker.space.lg,
  padding: theme.maker.space.md,
  gap: theme.maker.space.sm,
  borderRadius: theme.maker.corner.container,
  cursor: 'auto',
  color: theme.maker.text.primary,
  '& > div': { width: '100%', minWidth: 0, overflowWrap: 'anywhere' },
  '& h2': { ...theme.typography.label, margin: 0, ...ring(theme) },
  '& p:last-child': { marginBottom: 0 },
}));

interface Props {
  append: boolean;
  onInsert: (doc: PageDoc) => void;
  onClose: () => void;
}

type State = 'checking' | 'offline' | 'unavailable' | 'ready' | 'writing' | PageDraft;

async function availability(): Promise<State> {
  const answer = await checkDrafting();
  if (!answer.ok) {
    return 'offline';
  }
  return answer.data.available ? 'ready' : 'unavailable';
}

function useDraft() {
  const [state, setState] = useState<State>('checking');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (state !== 'checking') {
      return;
    }
    let left = false;
    void availability().then((next) => {
      if (!left) {
        setState(next);
      }
    });
    return () => {
      left = true;
    };
  }, [state]);

  const generate = async () => {
    if (state !== 'ready' || !topic.trim()) {
      return;
    }
    setError('');
    setState('writing');
    const result = await requestDraft(topic.trim());
    if (result.ok) {
      setState(result.data);
    } else if (result.code === 'conflict') {
      setState('unavailable');
    } else {
      setState('ready');
      setError(result.code === 'too_many_requests' ? C.draftLimit : C.draftFailed);
    }
  };
  return { state, setState, topic, setTopic, error, generate };
}

type TopicProps = Pick<Props, 'onClose'> & { draft: ReturnType<typeof useDraft> };

function Availability({ draft: { state, setState }, onClose }: TopicProps) {
  return (
    <>
      {state === 'checking' && <div role="status">{C.checking}</div>}
      {state === 'unavailable' && <Notice role="status">{C.unavailable}</Notice>}
      {state === 'offline' && (
        <Notice tone="warning" role="alert">
          {C.checkFailed}
        </Notice>
      )}
      <Button autoFocus variant="secondary" onClick={onClose}>
        {C.cancel}
      </Button>
      {state === 'offline' && <Button onClick={() => setState('checking')}>{C.again}</Button>}
    </>
  );
}

function Topic({ draft, onClose }: TopicProps) {
  const { state, topic, setTopic, error } = draft;
  const writing = state === 'writing';
  if (state !== 'ready' && !writing) {
    return <Availability draft={draft} onClose={onClose} />;
  }
  return (
    <>
      <TextField
        autoFocus
        label={C.topic}
        hint={C.topicHint}
        maxLength={MAX_PAGE_TOPIC}
        value={topic}
        readOnly={writing}
        onChange={(event) => setTopic(event.target.value)}
      />
      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      )}
      <Button variant="secondary" onClick={onClose}>
        {C.cancel}
      </Button>
      <Button type="submit" disabled={!topic.trim()} loading={writing} busyLabel={C.generating}>
        {C.generate}
      </Button>
    </>
  );
}

function focusReview(node: HTMLHeadingElement | null) {
  // A late reply must not take the cursor away from someone still typing in the lesson.
  if (node && document.activeElement === document.body) {
    node.focus();
  }
}

function Review({ paragraphs }: PageDraft) {
  return (
    <div>
      <h2 tabIndex={-1} ref={focusReview}>
        {C.review}
      </h2>
      {paragraphs.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
    </div>
  );
}

export function DraftPage({ append, onInsert, onClose }: Props): JSX.Element {
  const draft = useDraft();
  const { state, setState } = draft;
  return (
    <Form
      data-page-draft
      aria-label={C.draft}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void draft.generate();
      }}
    >
      {typeof state === 'object' ? (
        <>
          <Review paragraphs={state.paragraphs} />
          <Button variant="secondary" onClick={() => setState('ready')}>
            {C.discard}
          </Button>
          <Button onClick={() => onInsert({ type: 'doc', content: state.paragraphs.map(line) })}>
            {append ? C.appendDraft : C.insertDraft}
          </Button>
        </>
      ) : (
        <Topic draft={draft} onClose={onClose} />
      )}
    </Form>
  );
}
