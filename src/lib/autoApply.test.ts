import { autoApplyButton, startConfirmation } from '@/lib/autoApply';
import type { Job } from '@/lib/types';

const job: Job = { public_slug: 'a', title: 'T', company: 'Acme', auto_apply_available: true };

describe('autoApplyButton', () => {
  it.each([
    ['a non-Pro reader', job, false],
    ['a closed posting', { ...job, closed_at: '2027-01-01T00:00:00Z' }, true],
    ['a form freehire cannot drive', { ...job, auto_apply_available: false }, true],
  ])('offers nothing to %s', (_name, item, isPro) => {
    expect(autoApplyButton({ job: item, isPro })).toBeNull();
  });

  it('starts an attempt where there is none', () => {
    expect(autoApplyButton({ job, isPro: true })).toEqual({ label: 'Auto-apply', action: 'start' });
  });

  it.each([
    ['tailoring', 'Auto-apply queued', 'open'],
    ['approved', 'Auto-apply queued', 'open'],
    ['pending_review', 'Review application', 'open'],
    ['blocked', 'Finish in chat', 'open'],
    ['tailor_failed', 'Finish in chat', 'open'],
    ['failed', 'Finish in chat', 'open'],
    ['declined', 'Auto-apply declined', 'none'],
    ['submitted', 'Already applied', 'none'],
    ['already_applied', 'Already applied', 'none'],
  ] as const)('shows a %s attempt as "%s"', (listed, label, action) => {
    expect(autoApplyButton({ job, listed, isPro: true })).toEqual({ label, action });
  });

  it('falls back to the job’s own status, and prefers the list over it', () => {
    const queued = { ...job, auto_apply_status: 'queued' as const };

    expect(autoApplyButton({ job: queued, isPro: true })?.label).toBe('Auto-apply queued');
    expect(autoApplyButton({ job: queued, listed: 'pending_review', isPro: true })?.label).toBe(
      'Review application',
    );
  });
});

describe('startConfirmation', () => {
  it('promises approval only where the setting says so', () => {
    expect(startConfirmation('Acme', true)).toContain('Nothing is sent until you approve it');
    expect(startConfirmation('Acme', false)).toContain('without asking you again');
    expect(startConfirmation('Acme', undefined)).toContain('without asking you again');
  });
});
