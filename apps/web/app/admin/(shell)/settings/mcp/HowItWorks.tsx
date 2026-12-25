'use client';

import { IconTile, InlineCode, PanelCard, PersonIcon, SlidersIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { ASSISTANT_CLIENTS } from '../../../../_mcp/assistants.data';
import * as Steps from '../../../../_mcp/ConnectSteps.styles';
import { PARTS, type GuideStep } from './guide.data';
import * as S from './Guide.styles';

const ICONS = { admin: <SlidersIcon />, person: <PersonIcon /> };

const ClientIds = (): JSX.Element => (
  <S.Clients>
    {Object.values(ASSISTANT_CLIENTS).map(({ name, clientId }) => (
      <div key={clientId}>
        <dt>{name}</dt>
        <dd>
          <InlineCode size="md">{clientId}</InlineCode>
        </dd>
      </div>
    ))}
  </S.Clients>
);

interface StepProps {
  number: number;
  step: GuideStep;
  off: string | null;
}

const Step = ({ number, step, off }: StepProps): JSX.Element => (
  <Steps.Step>
    <Steps.Number size={Steps.NUMBER_SIZE}>{number}</Steps.Number>
    <div>
      <Steps.Title>{step.title}</Steps.Title>
      <Steps.Detail>{step.detail}</Steps.Detail>
      {step.groupsOff && off ? <Steps.Detail>{off}</Steps.Detail> : null}
      {step.clientIds ? <ClientIds /> : null}
    </div>
  </Steps.Step>
);

type PartProps = Omit<(typeof PARTS)[number], 'key'> &
  Pick<StepProps, 'off'> & { icon: JSX.Element };

function Part({ icon, title, steps, off }: PartProps): JSX.Element {
  const id = useId();
  return (
    <PanelCard outerSx={{ padding: 0 }}>
      <S.Part aria-labelledby={id}>
        <S.Heading>
          <IconTile aria-hidden="true">{icon}</IconTile>
          <h3 id={id}>{title}</h3>
        </S.Heading>
        <S.Steps>
          {steps.map((step, index) => (
            <Step key={step.title} number={index + 1} step={step} off={off} />
          ))}
        </S.Steps>
      </S.Part>
    </PanelCard>
  );
}

/** What an admin sets up, beside what a person then goes through. */
export const HowItWorks = ({ off }: Pick<StepProps, 'off'>): JSX.Element => (
  <S.Parts>
    {PARTS.map(({ key, ...part }) => (
      <Part key={key} icon={ICONS[key]} off={off} {...part} />
    ))}
  </S.Parts>
);
