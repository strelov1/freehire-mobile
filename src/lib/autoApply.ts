/**
 * Auto-apply: freehire tailors the CV, drafts the form's answers and submits the
 * application to the employer. The rules and wording here are ported from the web
 * (hire/web/src/lib/autoApplyButton.ts and its activity messages).
 */

import type { Job } from './types';

export type AutoApplyStatus =
  | 'tailoring'
  | 'pending_review'
  | 'approved'
  | 'blocked'
  | 'declined'
  | 'failed'
  | 'tailor_failed'
  | 'submitted'
  | 'already_applied';

/** One of the caller's live attempts, or a submission from the last 30 days. */
export type AutoApplyItem = {
  job_slug: string;
  title: string;
  company: string;
  status: AutoApplyStatus;
  last_activity_at: string;
};

export const AUTO_APPLY_STATUS: Record<AutoApplyStatus, { label: string; detail: string }> = {
  tailoring: {
    label: 'Preparing application',
    detail: 'Your CV and application answers are being prepared.',
  },
  pending_review: {
    label: 'Needs your review',
    detail: 'Review your CV and answers before approving submission.',
  },
  approved: {
    label: 'Approved · awaiting submission',
    detail: 'You approved this application. It has not been submitted yet.',
  },
  blocked: {
    label: 'Needs attention',
    detail: 'Open the application to see what stopped it and what to do next.',
  },
  declined: {
    label: 'Declined',
    detail: 'You declined this application. It will not be submitted.',
  },
  failed: {
    label: 'Submission failed',
    detail: 'Open the application to check the outcome and available next steps.',
  },
  tailor_failed: {
    label: 'CV preparation failed',
    detail: 'CV preparation stopped. Open the application to try again.',
  },
  submitted: { label: 'Submitted', detail: 'The application was submitted to the employer.' },
  already_applied: {
    label: 'Already applied',
    detail: "The employer's site says your application is already there. We won't send it again.",
  },
};

export type AutoApplyButton = {
  label: string;
  /** Start an attempt, open its conversation, or nothing at all. */
  action: 'start' | 'open' | 'none';
};

/**
 * The job screen's auto-apply button, or null where there is none: a non-Pro
 * reader, a closed posting, or a form freehire cannot drive.
 *
 * `listed` is the attempt from the caller's list, which knows every stage;
 * the job's own `auto_apply_status` is the coarse fallback.
 */
export function autoApplyButton({
  job,
  listed,
  isPro,
}: {
  job: Job;
  listed?: AutoApplyStatus;
  isPro: boolean;
}): AutoApplyButton | null {
  if (!isPro || job.closed_at || !job.auto_apply_available) return null;
  const status = listed ?? (job.auto_apply_status === 'queued' ? 'tailoring' : job.auto_apply_status);

  switch (status) {
    case undefined:
    case null:
      return { label: 'Auto-apply', action: 'start' };
    case 'tailoring':
    case 'approved':
      return { label: 'Auto-apply queued', action: 'open' };
    case 'pending_review':
      return { label: 'Review application', action: 'open' };
    case 'blocked':
    case 'failed':
    case 'tailor_failed':
      return { label: 'Finish in chat', action: 'open' };
    case 'declined':
      return { label: 'Auto-apply declined', action: 'none' };
    case 'submitted':
    case 'already_applied':
      return { label: 'Already applied', action: 'none' };
  }
}

/** What the reader agrees to before an attempt starts. `confirmEach` is
 *  undefined while the setting is unknown, which must not promise a review. */
export function startConfirmation(company: string, confirmEach: boolean | undefined): string {
  const base = `freehire will tailor your CV, answer the form and apply to ${company || 'this company'} for you.`;
  return confirmEach
    ? `${base} Nothing is sent until you approve it.`
    : `${base} It may be sent without asking you again, unless the form has questions only you can answer.`;
}
