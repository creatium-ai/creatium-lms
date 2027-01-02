import { RemoteSearchSelect, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { DIRECT_MANAGER, DIRECT_MANAGER_HINT, START_DATE } from '../_copy/work';
import * as S from './styles';
import type { EditForm } from './useEditForm';
import { useManagerSearch } from './useManagerSearch';
import { personIn, personText } from './work-values';

interface WorkInputsProps {
  form: EditForm;
  /** Whose form it is: nobody is their own direct manager. */
  personId: string;
}

/** Who a person reports to and since when they work here, in their form. */
export function WorkInputs({ form, personId }: WorkInputsProps): JSX.Element {
  const { id, name } = personIn(form.values.directManagerId);
  const search = useManagerSearch(personId, id !== '');
  return (
    <S.Pairs>
      <RemoteSearchSelect
        id={form.idOf('directManagerId')}
        label={DIRECT_MANAGER}
        hint={DIRECT_MANAGER_HINT}
        placeholder="Find a colleague"
        searchLabel="Search by name or email"
        value={id || null}
        valueLabel={name}
        loadPage={search}
        errorText={() => 'People could not be searched just now. Try again.'}
        error={form.errors.directManagerId}
        onChange={(chosen, { label }) =>
          form.set('directManagerId', chosen && personText(chosen, String(label)))
        }
      />
      <TextField
        id={form.idOf('startDate')}
        label={START_DATE}
        type="date"
        autoComplete="off"
        value={form.values.startDate}
        error={form.errors.startDate}
        onChange={(event) => form.set('startDate', event.target.value)}
      />
    </S.Pairs>
  );
}
