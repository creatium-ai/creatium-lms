'use client';

import type { Person, PersonInvite } from '@open-lms/contracts';
import { Lozenge, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import * as C from '../_copy/invites';
import { isWaiting } from '../_person/rules';
import * as P from '../_person/styles';
import type { NotMailed } from './invited-when';
import { ExactWhen, Since, useExpired, useMailNow } from './InvitedWhen';
import { InviteOutcome } from './InviteOutcome';
import type { InviteActions, Invitee } from './useInviteActions';

interface FactsProps {
  invite: PersonInvite;
  /** The viewer has the button that sends it again, so the card may say to use it. */
  canResend: boolean;
  /** Sending it here a moment ago got no answer, so its mail is not on its way any more. */
  unsure: boolean;
}

/** That no email went out or may not have, and why. */
function MailFact({ mail, canResend }: { mail: NotMailed; canResend: boolean }): JSX.Element {
  return (
    <>
      <P.FactLabel>{C.EMAIL_LABEL}</P.FactLabel>
      <P.FactValue>
        <Lozenge tone="warning">{C.MAIL_LINE[mail]}</Lozenge>
        <P.Small>
          {C.MAIL_ABOUT[mail]}
          {canResend ? ` ${C.MAIL_HELP[mail]}` : null}
        </P.Small>
      </P.FactValue>
    </>
  );
}

/** When the invite went out, and until when its link works or that it ran out. */
function InviteFacts({ invite, canResend, unsure }: FactsProps): JSX.Element {
  const expired = useExpired(invite.expiresAt);
  const known = useMailNow(invite);
  const mail = known === 'sending' && unsure ? 'unsure' : known;
  return (
    <P.Facts>
      {mail === 'sent' || mail === 'sending' ? null : (
        <MailFact mail={mail} canResend={canResend && !(expired && mail === 'unsure')} />
      )}
      <P.FactLabel>{mail === 'sent' ? C.SENT_LABEL : C.LINK_MADE}</P.FactLabel>
      <P.FactValue>
        <P.Inline>
          <ExactWhen at={invite.sentAt} />
          <P.Small as="span">
            <Since at={invite.sentAt} />
          </P.Small>
        </P.Inline>
      </P.FactValue>
      <P.FactLabel>{expired ? C.LINK_EXPIRED : C.WORKS_UNTIL}</P.FactLabel>
      <P.FactValue>
        <ExactWhen at={invite.expiresAt} />
        {expired && canResend ? <P.Small>{C.EXPIRED_HELP}</P.Small> : null}
      </P.FactValue>
    </P.Facts>
  );
}

function InviteButtons({ who, actions }: { who: Invitee; actions: InviteActions }): JSX.Element {
  const busy = actions.pending !== null;
  return (
    <P.Buttons>
      <TouchButton
        variant="secondary"
        loading={busy && !actions.asked.open}
        busyLabel={C.RESENDING}
        onClick={() => void actions.resend(who)}
      >
        {who.invited ? C.RESEND_INVITE : C.SEND_INVITE}
      </TouchButton>
      {who.invited ? (
        <TouchButton
          variant="tertiary"
          aria-disabled={busy || undefined}
          onClick={() => actions.askCancel(who)}
        >
          {C.CANCEL_INVITE}
        </TouchButton>
      ) : null}
    </P.Buttons>
  );
}

export interface InviteSectionProps {
  person: Person;
  actions: InviteActions;
  /** The viewer may change this person's invite (`canChangeInvite`); the API decides in the end. */
  canManage: boolean;
}

/**
 * The invite of a person who has yet to sign in: when it went out, and the ways to send it, send
 * it again or cancel it. How the last of those ended stays on the page after the card is gone.
 */
export function InviteSection({ person, actions, canManage }: InviteSectionProps): JSX.Element {
  const { invite } = person;
  const who: Invitee = {
    id: person.id,
    name: person.displayName,
    email: person.email,
    invited: invite !== null,
  };
  return (
    <>
      {isWaiting(person) ? (
        <SectionCard title={C.INVITE_SECTION} description={C.INVITE_SECTION_ABOUT}>
          <P.Stack>
            {invite ? (
              <InviteFacts invite={invite} canResend={canManage} unsure={actions.unsure} />
            ) : (
              <P.Small>{C.NOT_INVITED_YET}</P.Small>
            )}
            {canManage ? <InviteButtons who={who} actions={actions} /> : null}
          </P.Stack>
        </SectionCard>
      ) : null}
      <InviteOutcome actions={actions} />
    </>
  );
}
