'use client';

import { IconTile, InlineCode, PanelCard, PersonIcon, SlidersIcon } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { ASSISTANT_CLIENTS } from '../../../../_mcp/assistants.data';
import * as Steps from '../../../../_mcp/ConnectSteps.styles';
import { PARTS, type GuideProps, type GuideStep } from './guide.data';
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
  groups: GuideProps['groups'];
}

const Step = ({ number, step, groups }: StepProps): JSX.Element => (
  <Steps.Step>
    <Steps.Number size={Steps.NUMBER_SIZE}>{number}</Steps.Number>
    <div>
      <Steps.Title>{step.title}</Steps.Title>
      {[step.detail, step.says?.(groups)].map((text) =>
        text ? <Steps.Detail key={text}>{text}</Steps.Detail> : null,
      )}
      {step.clientIds ? <ClientIds /> : null}
    </div>
  </Steps.Step>
);

type PartProps = Omit<(typeof PARTS)[number], 'key'> & GuideProps & { icon: JSX.Element };

function Part({ icon, title, steps, groups }: PartProps): JSX.Element {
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
            <Step key={step.title} number={index + 1} step={step} groups={groups} />
          ))}
        </S.Steps>
      </S.Part>
    </PanelCard>
  );
}

/** What an admin sets up, beside what a person then goes through. */
export const HowItWorks = ({ groups }: GuideProps): JSX.Element => (
  <S.Parts>
    {PARTS.map(({ key, ...part }) => (
      <Part key={key} icon={ICONS[key]} groups={groups} {...part} />
    ))}
  </S.Parts>
);
