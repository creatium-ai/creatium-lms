import type { JSX } from 'react';
import { SrOnly } from '../../data/shared/SrOnly';
import { ToggleOptionRoot, ToggleTrack } from './ToggleGroup.styles';
import type { ToggleGroupOption, ToggleGroupProps } from './ToggleGroup.types';

const hasIcon = ({ icon }: ToggleGroupOption): boolean => icon !== undefined;

function OptionFace({ label, icon }: ToggleGroupOption): JSX.Element {
  return icon === undefined ? (
    <>{label}</>
  ) : (
    <>
      {icon}
      <SrOnly>{label}</SrOnly>
    </>
  );
}

/** A few choices side by side with one always chosen, such as a list filter. */
export function ToggleGroup(props: ToggleGroupProps): JSX.Element {
  const { options, value, onChange, ...root } = props;
  return (
    <ToggleTrack {...root} role="group" data-icons={options.some(hasIcon) || undefined}>
      {options.map((option) => (
        <ToggleOptionRoot
          key={option.value}
          type="button"
          title={hasIcon(option) && typeof option.label === 'string' ? option.label : undefined}
          aria-pressed={option.value === value}
          onClick={() => (option.value === value ? undefined : onChange(option.value))}
        >
          <OptionFace {...option} />
        </ToggleOptionRoot>
      ))}
    </ToggleTrack>
  );
}
