import type { PriorLearning } from '@open-lms/contracts';
import type { JSX } from 'react';
import { LocalDate } from '../(learner)/_courses/LocalDate';
import { VisuallyHidden } from '../admin/_ui/parts';
import { downloadText, PRIOR, stateText } from './copy';
import { Line, Open, Parts, Quiet, Row } from './styles';

interface DetailsProps {
  item: PriorLearning;
  /** Where its file is for who looks. */
  file: string;
}

/** Who gave it and when, for as long as it holds. */
export function Given({ item }: Pick<DetailsProps, 'item'>): JSX.Element {
  return (
    <>
      {item.issuer}, <LocalDate iso={item.issuedOn} />
      {item.expiresOn === null ? null : (
        <>
          {' to '}
          <LocalDate iso={item.expiresOn} />
        </>
      )}
    </>
  );
}

/** All there is about one certificate from elsewhere, with its link and its file. */
export function Details({ item, file }: DetailsProps): JSX.Element {
  const { link, reason } = item;
  return (
    <Parts>
      <Line>
        <Given item={item} />
      </Line>
      <div>
        <Line>{stateText(item)}</Line>
        {reason === null ? null : <Quiet>{reason}</Quiet>}
      </div>
      {link === null && item.file === null ? null : (
        <Row>
          {link?.startsWith('https://') ? (
            <Open href={link} target="_blank" rel="noopener noreferrer">
              {PRIOR.link} <VisuallyHidden>{PRIOR.opens}</VisuallyHidden>
            </Open>
          ) : null}
          {item.file === null ? null : (
            <Open href={file} download>
              {downloadText(item.file)}
            </Open>
          )}
        </Row>
      )}
    </Parts>
  );
}
