import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

import { renderedText } from '@/__tests__/renderedText';
import { AutoApplyBar } from '@/components/AutoApplyBar';
import { startAutoApply } from '@/lib/autoApplyApi';
import type { Job } from '@/lib/types';

const mockState = { isPro: true, attempts: [] as { job_slug: string; status: string }[], pending: false };
const mockOpen = jest.fn();

jest.mock('@/lib/autoApplyApi', () => ({ startAutoApply: jest.fn() }));
jest.mock('@/lib/useAutoApply', () => ({
  useIsPro: () => mockState.isPro,
  useAutoApplyList: () => ({ data: mockState.attempts, isPending: mockState.pending, isError: false }),
  useConfirmEach: () => ({ data: false }),
  useOwnedAction: () => ({
    run: (action: (signal: AbortSignal, epoch: number) => Promise<void>) =>
      action(new AbortController().signal, 1),
    openChat: (slug: string) => mockOpen(slug),
    pending: false,
    error: null,
  }),
}));

const job: Job = { public_slug: 'acme-engineer', title: 'T', company: 'Acme', auto_apply_available: true };

function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(<AutoApplyBar job={job} />);
  });
  return renderer;
}

function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const target = renderer.root
    .findAll((n) => typeof n.props?.onPress === 'function')
    .filter((n) => n.findAll((child) => child.props?.children === label).length > 0)
    .at(-1)!;
  act(() => target.props.onPress());
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockState, { isPro: true, attempts: [], pending: false });
});

it('renders nothing for a non-Pro reader, or before the attempts are known', () => {
  mockState.isPro = false;
  expect(render().toJSON()).toBeNull();

  Object.assign(mockState, { isPro: true, pending: true });
  expect(render().toJSON()).toBeNull();
});

it('asks before it starts an application', () => {
  const renderer = render();

  press(renderer, 'Auto-apply');

  // A real application to an employer: one tap must not send it.
  expect(startAutoApply).not.toHaveBeenCalled();
  expect(renderedText(renderer).join(' ')).toContain('Apply automatically?');
});

it('opens the conversation of an attempt that needs the reader', () => {
  mockState.attempts = [{ job_slug: job.public_slug, status: 'pending_review' }];

  press(render(), 'Review application');

  expect(mockOpen).toHaveBeenCalledWith(job.public_slug);
  expect(startAutoApply).not.toHaveBeenCalled();
});
