import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

import { renderedText } from '@/__tests__/renderedText';
import { JobCard } from '@/components/JobCard';
import type { Job } from '@/lib/types';

// The swipe wrapper pulls in reanimated's worklets, which have no native side in
// jest — the reason this card had no render test until now. It contributes
// nothing to what is asserted here, so it stands in as a passthrough.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

// The card reads four hooks for state that has nothing to do with what it draws
// here. Mocked so each test can state one thing: who is looking at the card.
const mockAuth = { user: null as { id: number } | null };
const mockProfile = { data: null as { skills: string[] } | null };

jest.mock('@/lib/authStore', () => ({ useAuth: () => mockAuth }));
jest.mock('@/lib/useProfile', () => ({ useProfile: () => mockProfile }));
jest.mock('@/lib/useSavedJobs', () => ({
  useSavedJobs: () => ({ isSaved: () => false, toggle: jest.fn() }),
}));
jest.mock('@/lib/useDismissedJobs', () => ({
  useDismissedJobs: () => ({ hide: jest.fn() }),
}));

const job: Job = {
  public_slug: 'stripe-senior-engineer',
  title: 'Senior Backend Engineer',
  company: 'Stripe',
  skills: ['react', 'typescript', 'graphql', 'nodejs', 'aws'],
  enrichment: { salary_min: 120000, salary_max: 160000, salary_currency: 'USD', salary_period: 'year' },
} as Job;

function render(item: Job = job) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(<JobCard job={item} />);
  });
  return renderer;
}

const text = (renderer: ReactTestRenderer.ReactTestRenderer) => renderedText(renderer).join(' ');

describe('JobCard profile match', () => {
  beforeEach(() => {
    mockAuth.user = null;
    mockProfile.data = null;
  });

  it('shows a signed-out viewer neutral chips and no match', () => {
    // No blurred teaser on a card: the web dropped it from its feed.
    const drawn = text(render());

    expect(drawn).not.toMatch(/\d+% ·/);
    expect(drawn).toContain('TypeScript');
  });

  it('shows a signed-in viewer with no profile skills no match either', () => {
    mockAuth.user = { id: 7 };
    mockProfile.data = { skills: [] };

    expect(text(render())).not.toMatch(/\d+% ·/);
  });

  it('shows a viewer with profile skills their real coverage', () => {
    mockAuth.user = { id: 7 };
    mockProfile.data = { skills: ['react', 'typescript'] };

    expect(text(render())).toContain('40% · 2/5 skills');
  });
});

describe('JobCard layout', () => {
  beforeEach(() => {
    mockAuth.user = null;
    mockProfile.data = null;
  });

  it('puts the pay on the facts line, in compact notation', () => {
    expect(text(render())).toContain('120K – 160K $');
  });

  it('names the country beside its flag and only the city after it', () => {
    const renderer = render({
      ...job,
      work_mode: 'hybrid',
      regions: ['eu'],
      countries: ['fr'],
      location: 'Paris, France',
    } as Job);
    const drawn = renderedText(renderer);

    expect(drawn).toEqual(expect.arrayContaining(['Hybrid', '🇫🇷', 'France', 'Paris']));
    expect(drawn.join(' ')).not.toContain('Europe');
  });

  it('says where the posting was read from', () => {
    const drawn = renderedText(render({ ...job, source: 'whatjobs-uk', source_type: 'aggregator' } as Job));

    expect(drawn).toEqual(expect.arrayContaining(['WhatJobs', 'Aggregator']));
  });

  it('drops the company rail on the employer’s own screen, keeping the actions', () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = ReactTestRenderer.create(<JobCard job={job} hideCompany />);
    });

    expect(text(renderer)).not.toContain('Stripe');
    expect(renderer.root.findAll((n) => n.props?.accessibilityLabel === 'Share job')).not.toHaveLength(0);
  });

  it('offers the corner actions to assistive technology on the card itself', () => {
    const card = render().root.find((n) => typeof n.props?.onAccessibilityAction === 'function' && !!n.props.style);

    expect(card.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual([
      'activate',
      'save',
      'hide',
      'share',
    ]);
  });
});
