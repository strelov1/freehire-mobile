import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

import { renderedText } from '@/__tests__/renderedText';
import { JobActions } from '@/components/JobActions';
import type { Job } from '@/lib/types';

const mockState = {
  isPro: true,
  attempts: [] as { job_slug: string; status: string }[] | undefined,
  confirmEach: true,
  fetching: false,
};
const mockOpen = jest.fn();
const mockStart = jest.fn();

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('@/lib/useAutoApply', () => ({
  useIsPro: () => mockState.isPro,
  useAutoApplyList: () => ({ data: mockState.attempts, isError: false, refetch: jest.fn() }),
  useConfirmEach: () => ({
    data: mockState.confirmEach,
    isFetching: mockState.fetching,
    isError: false,
    refetch: jest.fn(),
  }),
  useOwnedAction: () => ({
    openChat: (slug: string) => mockOpen(slug),
    start: (target: unknown) => mockStart(target),
    pending: false,
    error: null,
  }),
}));

const job: Job = { public_slug: 'acme-engineer', title: 'T', company: 'Acme', auto_apply_available: true };

function render(shown: Job = job) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(<JobActions job={shown} />);
  });
  return renderer;
}

function rerender(renderer: ReactTestRenderer.ReactTestRenderer) {
  act(() => renderer.update(<JobActions job={job} />));
}

function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const target = renderer.root
    .findAll((n) => typeof n.props?.onPress === 'function')
    .filter((n) => n.findAll((child) => child.props?.children === label).length > 0)
    .at(-1)!;
  act(() => target.props.onPress());
}

const text = (renderer: ReactTestRenderer.ReactTestRenderer) => renderedText(renderer).join(' ');

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockState, { isPro: true, attempts: [], confirmEach: true, fetching: false });
});

it('renders nothing for a non-Pro reader, or before the attempts are known', () => {
  mockState.isPro = false;
  expect(render().toJSON()).toBeNull();

  Object.assign(mockState, { isPro: true, attempts: undefined });
  expect(render().toJSON()).toBeNull();
});

it('asks before it starts an application', () => {
  const renderer = render();

  press(renderer, 'Auto-apply');

  // A real application to an employer: one tap must not send it.
  expect(mockStart).not.toHaveBeenCalled();
  expect(text(renderer)).toContain('Nothing is sent until you approve it');
});

it('promises no review while the setting is still being read', () => {
  mockState.fetching = true;
  const renderer = render();

  press(renderer, 'Auto-apply');

  expect(text(renderer)).toContain('without asking you again');
});

it('drops the question when the offer goes away', () => {
  const renderer = render();
  press(renderer, 'Auto-apply');

  mockState.isPro = false;
  rerender(renderer);

  expect(text(renderer)).not.toContain('Apply automatically?');
});

// The public API sends `apply_url` and leaves `url` empty.
it('links out to the posting by its apply_url', () => {
  const openBrowser = jest.mocked(WebBrowser.openBrowserAsync);
  Object.assign(mockState, { isPro: false });
  const renderer = render({ ...job, url: '', apply_url: 'https://example.com/apply' });

  press(renderer, 'Show →');

  expect(openBrowser).toHaveBeenCalledWith('https://example.com/apply');
});

it('does not bring the question back once the offer has gone', () => {
  const renderer = render({ ...job, url: '' });
  press(renderer, 'Auto-apply');

  mockState.isPro = false;
  act(() => renderer.update(<JobActions job={{ ...job, url: '' }} />));
  mockState.isPro = true;
  act(() => renderer.update(<JobActions job={{ ...job, url: '' }} />));

  expect(text(renderer)).not.toContain('Apply automatically?');
});

it('opens the conversation of an attempt that needs the reader', () => {
  mockState.attempts = [{ job_slug: job.public_slug, status: 'pending_review' }];

  press(render(), 'Review application');

  expect(mockOpen).toHaveBeenCalledWith(job.public_slug);
  expect(mockStart).not.toHaveBeenCalled();
});
