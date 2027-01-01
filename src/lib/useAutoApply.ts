import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import type { AutoApplyItem } from './autoApply';
import { getConfirmEach, listAutoApply, setConfirmEach, startAutoApply } from './autoApplyApi';
import { useAuth } from './authStore';
import { privateKeys } from './queryKeys';
import { ApiError } from './transport';
import type { Job } from './types';
import { usePlan } from './usePlan';
import { assistantApi } from '@/features/assistant/api/assistantApi';
import { isProLive } from '@/features/billing/model/planView';

export function useIsPro(): boolean {
  const { user } = useAuth();
  const { data } = usePlan();
  return !!user && isProLive(data);
}

/** The caller's attempts. Read only for Pro, the one plan that has any to act on. */
export function useAutoApplyList() {
  const { user, sessionEpoch } = useAuth();
  const isPro = useIsPro();
  const queryClient = useQueryClient();
  const userId = user?.id ?? 0;
  // An attempt moves while its chat or another screen is on top: re-read on return.
  useFocusEffect(
    useCallback(() => {
      if (userId) void queryClient.invalidateQueries({ queryKey: privateKeys.autoApply(userId) });
    }, [queryClient, userId]),
  );
  return useQuery({
    queryKey: privateKeys.autoApply(userId),
    queryFn: ({ signal }) => listAutoApply(sessionEpoch, signal),
    enabled: isPro,
    staleTime: 15_000,
  });
}

export function useConfirmEach() {
  const { user, sessionEpoch } = useAuth();
  const isPro = useIsPro();
  return useQuery({
    queryKey: privateKeys.autoApplySettings(user?.id ?? 0),
    queryFn: ({ signal }) => getConfirmEach(sessionEpoch, signal),
    enabled: isPro,
    staleTime: 15_000,
  });
}

/** The sentence to show for a failed request: the server's own where it has one. */
export function autoApplyError(error: unknown): string {
  if (error instanceof ApiError && error.serverError) return error.serverError;
  return 'Something went wrong. Please try again.';
}

/**
 * Runs one account-bound request at a time, dropping its outcome if the reader
 * has signed out or switched accounts meanwhile.
 */
export function useOwnedAction() {
  const { user, sessionEpoch, isOwnerCurrent, createPrivateMutation } = useAuth();
  const queryClient = useQueryClient();
  const navigation = useNavigation();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ epoch: number; message: string } | null>(null);
  // Another account's refusal is not this one's to read.
  const error = failure?.epoch === sessionEpoch ? failure.message : null;

  const run = useCallback(
    async (action: (signal: AbortSignal, epoch: number) => Promise<void>) => {
      if (!user || running.current) return;
      const owner = { userId: user.id, sessionEpoch };
      if (!isOwnerCurrent(owner)) return;
      const transport = createPrivateMutation(owner);
      running.current = true;
      setPending(true);
      setFailure(null);
      try {
        await action(transport.signal, sessionEpoch);
      } catch (cause) {
        if (!transport.signal.aborted && isOwnerCurrent(owner)) {
          setFailure({ epoch: sessionEpoch, message: autoApplyError(cause) });
        }
      }
      transport.release();
      // Not awaited: a slow re-read must not hold the button after the action settled.
      if (isOwnerCurrent(owner)) void queryClient.invalidateQueries({ queryKey: privateKeys.autoApply(owner.userId) });
      running.current = false;
      setPending(false);
    },
    [user, sessionEpoch, isOwnerCurrent, createPrivateMutation, queryClient],
  );

  /** Opens the conversation an attempt is reviewed and finished in — unless the
   *  reader has left the screen that asked while it was loading. */
  const openChat = useCallback(
    (slug: string) =>
      run(async (signal, epoch) => {
        const session = await assistantApi(epoch).applyChat(slug, signal);
        // Unfocused once the reader has moved on, even with this screen still mounted underneath.
        if (signal.aborted || !navigation.isFocused()) return;
        router.push({ pathname: '/assistant/[id]', params: { id: session.id } });
      }),
    [run, navigation],
  );

  /** Queues an attempt and shows it as queued at once, whatever the re-read says. */
  const start = useCallback(
    ({ public_slug: slug, title, company }: Job) =>
      run(async (signal, epoch) => {
        await startAutoApply(slug, epoch, signal);
        if (!user || signal.aborted) return;
        queryClient.setQueryData<AutoApplyItem[]>(privateKeys.autoApply(user.id), (items = []) => [
          { job_slug: slug, title, company, status: 'tailoring', last_activity_at: new Date().toISOString() },
          ...items.filter((item) => item.job_slug !== slug),
        ]);
        // Queuing also puts the job on the tracking board.
        void queryClient.invalidateQueries({ queryKey: privateKeys.tracker(user.id) });
      }),
    [run, user, queryClient],
  );

  /** Saves the setting. Whatever happens to the reply, the next read is the server's. */
  const saveConfirmEach = useCallback(
    (next: boolean) =>
      run(async (signal, epoch) => {
        if (!user) return;
        const queryKey = privateKeys.autoApplySettings(user.id);
        // A read already on its way would land after the save and undo it here.
        await queryClient.cancelQueries({ queryKey });
        try {
          const saved = await setConfirmEach(next, epoch, signal);
          if (!signal.aborted) queryClient.setQueryData(queryKey, saved);
        } finally {
          void queryClient.invalidateQueries({ queryKey });
        }
      }),
    [run, user, queryClient],
  );

  return { openChat, start, saveConfirmEach, pending, error };
}
