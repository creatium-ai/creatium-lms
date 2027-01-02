'use client';

import { Button, Notice, RemoteSearchSelect, Select } from '@open-lms/maker-ui';
import { useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react';
import type { CourseModules } from '../../../../../_api/course-shape';
import {
  attachLibraryPackageAction,
  type AttachLibraryPackageAnswer,
} from '../../_actions/attach-library-package';
import { Stack } from '../pick/styles';
import { attachNotice, type AttachNotice, type PackageReview } from './attach-copy';
import { packagePages, type LoadPackagePage, type PackageKind } from './package-pages';
import type { ReviewedPackageTarget } from './target';

const FORMATS = [
  { value: 'scorm', label: 'SCORM' },
  { value: 'cmi5', label: 'cmi5' },
] as const;

interface SelectedPackage {
  id: string;
  title: string;
}

export interface PackagePickerProps {
  target: ReviewedPackageTarget;
  /** Active packages of the requested kind in the current company, in server cursor order. */
  load: LoadPackagePage;
  onAttached: (modules: CourseModules) => void;
  /** Opens a fresh review. A returned outline does not prove which write occurred. */
  onReview: (review: PackageReview) => void;
  /** Hears when an answer is awaited, so nothing around it is closed meanwhile. */
  onSending?: (isSending: boolean) => void;
}

function send(target: ReviewedPackageTarget, libraryItemId: string) {
  const { courseId, moduleId, revision, wasPublished } = target;
  return attachLibraryPackageAction(
    { courseId, moduleId },
    { libraryItemId, revision, wasPublished },
  ).catch((): AttachLibraryPackageAnswer => ({ kind: 'uncertain', modules: null }));
}

function useAttach(props: PackagePickerProps, clearSelection: () => void) {
  const { target, onAttached, onSending } = props;
  const submitted = useRef(false);
  const active = useRef(false);
  const [phase, setPhase] = useState<'idle' | 'sending' | 'settled'>('idle');
  const [notice, setNotice] = useState<AttachNotice | null>(null);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const attach = async (item: SelectedPackage | null) => {
    if (!item || submitted.current) {
      return;
    }
    submitted.current = true;
    setPhase('sending');
    setNotice(null);
    onSending?.(true);
    const answer = await send(target, item.id);
    onSending?.(false);
    if (!active.current) {
      return;
    }
    if (answer.kind === 'attached') {
      setPhase('settled');
      onAttached(answer.modules);
      return;
    }
    const next = attachNotice(answer);
    setNotice(next);
    if (next.chooseAgain) {
      clearSelection();
      submitted.current = false;
    }
    setPhase(next.chooseAgain ? 'idle' : 'settled');
  };
  return { attach, sending: phase === 'sending', notice, locked: phase !== 'idle' };
}

interface FieldsProps {
  load: LoadPackagePage;
  selected: SelectedPackage | null;
  select: (chosen: SelectedPackage | null) => void;
  locked: boolean;
}

function Fields({ load, selected, select, locked }: FieldsProps): JSX.Element {
  const [format, setFormat] = useState<PackageKind>('scorm');
  const loadPage = useMemo(() => packagePages(format, load), [format, load]);
  return (
    <>
      <Select
        label="Package type"
        options={FORMATS}
        value={format}
        disabled={locked}
        onChange={(value) => {
          if (value === 'scorm' || value === 'cmi5') {
            setFormat(value);
            select(null);
          }
        }}
      />
      <RemoteSearchSelect
        key={format}
        label="Package"
        searchLabel="Search packages"
        value={selected?.id ?? null}
        valueLabel={selected?.title ?? ''}
        loadPage={loadPage}
        disabled={locked}
        onChange={(id, { label }) => select({ id, title: label })}
      />
    </>
  );
}

function Picker(props: PackagePickerProps): JSX.Element {
  const { target, load, onReview } = props;
  const [selected, setSelected] = useState<SelectedPackage | null>(null);
  const { attach, sending, notice, locked } = useAttach(props, () => setSelected(null));
  const review = notice?.review;
  return (
    <Stack>
      <Fields {...{ load, selected, locked }} select={setSelected} />
      {target.wasPublished ? <Notice>This adds lessons to the published course.</Notice> : null}
      {notice ? (
        <Notice tone="warning" role="alert">
          {notice.message}
        </Notice>
      ) : null}
      {review ? (
        <Button type="button" onClick={() => onReview(review)}>
          Review course
        </Button>
      ) : null}
      <Button
        type="button"
        loading={sending}
        disabled={locked || selected === null}
        onClick={() => void attach(selected)}
      >
        Attach package
      </Button>
    </Stack>
  );
}

/** Mounted by a saved-course editor only after the server advertises package attachment. */
export function PackagePicker(props: PackagePickerProps): JSX.Element {
  const { courseId, moduleId, revision, wasPublished } = props.target;
  return <Picker key={JSON.stringify([courseId, moduleId, revision, wasPublished])} {...props} />;
}
