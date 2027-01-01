import type { AutoApplyItem } from './autoApply';
import { request } from './transport';

export async function listAutoApply(sessionEpoch: number, signal?: AbortSignal): Promise<AutoApplyItem[]> {
  const { data } = await request<{ data: { attempts: AutoApplyItem[] } }>('/api/v1/me/auto-apply', {
    authMode: 'required',
    sessionEpoch,
    signal,
    cache: 'no-store',
  });
  return data.attempts;
}

/** Queues an attempt. Refusals carry a sentence meant for the reader: 402 out of
 *  allowance, 409 no résumé, already applied or already declined. */
export async function startAutoApply(slug: string, sessionEpoch: number, signal?: AbortSignal): Promise<void> {
  await request(`/api/v1/jobs/${encodeURIComponent(slug)}/auto-apply`, {
    method: 'POST',
    authMode: 'required',
    sessionEpoch,
    signal,
  });
}

/** Whether every application waits for the reader's approval before it is sent. */
export async function getConfirmEach(sessionEpoch: number, signal?: AbortSignal): Promise<boolean> {
  const { data } = await request<{ data: { confirm_each: boolean } }>('/api/v1/me/auto-apply-settings', {
    authMode: 'required',
    sessionEpoch,
    signal,
    cache: 'no-store',
  });
  return data.confirm_each;
}

export async function setConfirmEach(
  confirmEach: boolean,
  sessionEpoch: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const { data } = await request<{ data: { confirm_each: boolean } }>('/api/v1/me/auto-apply-settings', {
    method: 'PUT',
    body: { confirm_each: confirmEach },
    authMode: 'required',
    sessionEpoch,
    signal,
  });
  return data.confirm_each;
}
