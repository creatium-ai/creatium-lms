import type { CalendarImportCheck } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Soft } from '../../settings/people-fields/_screen/styles';
import * as Rows from '../../settings/sign-in/_screen/styles';
import { whenText } from '../_copy';
import { AudienceFields, type AudienceForm } from '../_screen/AudienceFields';
import * as C from './copy';
import type { Seen } from './useCalendarImport';

/** Enough to see whether it is the right file. */
const SHOWN = 100;

type Item = CalendarImportCheck['items'][number];

const ItemRow = ({ item }: { item: Item }): JSX.Element => (
  <Rows.Row>
    <Rows.TokenText>
      <Rows.Name>{item.title}</Rows.Name>
      <Rows.Facts>
        <span>{C.STATES[item.state]}</span>
        <span>{whenText(item)}</span>
        {item.place ? <span>{item.place}</span> : null}
      </Rows.Facts>
    </Rows.TokenText>
  </Rows.Row>
);

function Items({ items }: { items: readonly Item[] }): JSX.Element {
  const more = items.length - SHOWN;
  return (
    <section>
      <Rows.Subhead>{C.CHANGES}</Rows.Subhead>
      <Rows.WideRows aria-label={C.CHANGES}>
        {items.slice(0, SHOWN).map((item, index) => (
          <ItemRow key={index} item={item} />
        ))}
      </Rows.WideRows>
      {more > 0 ? <Soft>{C.moreText(more)}</Soft> : null}
    </section>
  );
}

const LeftOut = ({ leftOut }: Pick<CalendarImportCheck, 'leftOut'>): JSX.Element => (
  <section>
    <Rows.Subhead>{C.LEFT_OUT}</Rows.Subhead>
    <Rows.WideRows aria-label={C.LEFT_OUT}>
      {leftOut.map((one) => (
        <Rows.Row key={one.reason}>
          <Rows.TokenText>{C.leftOutText(one)}</Rows.TokenText>
        </Rows.Row>
      ))}
    </Rows.WideRows>
  </section>
);

/** What the file is, in a few words. */
export function Summary({ seen }: { seen: Seen }): JSX.Element {
  const { counts, items } = seen.check;
  return (
    <div>
      <Rows.Name>{seen.name}</Rows.Name>
      <Soft>{items.length === 0 ? C.NOTHING : C.countsText(counts)}</Soft>
      {counts.same > 0 ? <Soft>{C.sameText(counts.same)}</Soft> : null}
      {counts.hidden > 0 ? <Soft>{C.hiddenText(counts.hidden)}</Soft> : null}
    </div>
  );
}

/** What a file would do, and who its new events are for. */
export function Preview({ seen, form }: { seen: Seen; form: AudienceForm }): JSX.Element {
  const { counts, unclear, items, leftOut } = seen.check;
  return (
    <>
      {items.length > 0 ? <Items items={items} /> : null}
      {leftOut.length > 0 ? <LeftOut leftOut={leftOut} /> : null}
      {unclear.count > 0 ? <Notice tone="warning">{C.unclearText(unclear)}</Notice> : null}
      {counts.new > counts.following ? <AudienceFields form={form} forAll /> : null}
      {counts.following > 0 ? <Soft>{C.followingText(counts.following)}</Soft> : null}
      {counts.changed > 0 ? <Soft>{C.KEEPS}</Soft> : null}
    </>
  );
}
