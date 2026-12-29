'use client';

import { MAX_JOIN_DOMAINS, type DomainJoinSettings } from '@open-lms/contracts';
import { Button, Notice, Switch, TextArea, UsersIcon } from '@open-lms/maker-ui';
import { useState, useTransition, type SubmitEvent } from 'react';
import { Copyable } from '../../../../../_ui/Copyable';
import { Fold, Lead } from '../../../../_ui/Fold';
import { saveDomainJoin, type JoinSaveResult } from '../_actions/domain-join';
import * as C from '../_copy/domain-join';
import * as S from './styles';

const listOf = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const linesOf = (settings: DomainJoinSettings) => settings.domains.join('\n');
type Answer = JoinSaveResult['kind'];

function useDomains(initial: DomainJoinSettings) {
  const [settings, setSettings] = useState(initial);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [domains, setDomains] = useState(() => linesOf(initial));
  const [answer, setAnswer] = useState<Answer>();
  const [busy, start] = useTransition();
  const edit = (text: string) => {
    setDomains(text);
    setAnswer(undefined);
  };
  const toggle = (on: boolean) => {
    setEnabled(on);
    setAnswer(undefined);
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = { enabled, domains: listOf(domains), version: settings.version };
    setAnswer(undefined);
    start(async () => {
      try {
        const result = await saveDomainJoin(body);
        if (result.kind === 'saved') {
          setSettings(result.settings);
          setEnabled(result.settings.enabled);
          setDomains(linesOf(result.settings));
        }
        setAnswer(result.kind);
      } catch {
        setAnswer('failed');
      }
    });
  };
  const changed = enabled !== settings.enabled || domains !== linesOf(settings);
  return { settings, enabled, domains, answer, busy, changed, edit, toggle, submit };
}

function DomainFields({ form }: { form: ReturnType<typeof useDomains> }) {
  const { settings, busy, enabled, domains, toggle, edit } = form;
  return (
    <>
      <Switch
        label="Let people join"
        checked={enabled}
        onChange={toggle}
        disabled={busy || (!settings.available && !enabled)}
      />
      <TextArea
        label="Work email domains"
        hint={C.HINT}
        placeholder="example.org"
        rows={3}
        maxLength={MAX_JOIN_DOMAINS * 254}
        spellCheck={false}
        autoCapitalize="none"
        autoComplete="off"
        value={domains}
        readOnly={busy}
        onChange={(event) => edit(event.target.value)}
      />
      <Lead>
        {C.DNS} <S.Whole>{C.RECORD}</S.Whole>.
      </Lead>
      <S.Proof>
        <Copyable label="TXT value" value={settings.proof} copy="Copy TXT value" />
      </S.Proof>
      <Lead>{C.EFFECT}</Lead>
    </>
  );
}

function Feedback({ answer }: { answer?: Answer }) {
  if (!answer) {
    return null;
  }
  return answer === 'saved' ? (
    <Notice tone="info" role="status">
      {C.MESSAGE[answer]}
    </Notice>
  ) : (
    <Notice tone="warning" role="alert">
      {C.MESSAGE[answer]}
    </Notice>
  );
}

export function DomainJoinCard({ settings }: { settings: DomainJoinSettings }) {
  const form = useDomains(settings);
  return (
    <Fold
      title={C.TITLE}
      icon={<UsersIcon size={22} />}
      state={form.settings.enabled ? 'On' : 'Off'}
    >
      <Lead>{C.LEAD}</Lead>
      {form.settings.available ? null : <Notice tone="neutral">{C.SETUP}</Notice>}
      <S.Form aria-label={C.TITLE} onSubmit={form.submit}>
        <DomainFields form={form} />
        <Feedback answer={form.answer} />
        <S.Under>
          <Button
            type="submit"
            loading={form.busy}
            disabled={!form.changed}
            busyLabel="Checking domains"
          >
            Save
          </Button>
        </S.Under>
      </S.Form>
    </Fold>
  );
}
