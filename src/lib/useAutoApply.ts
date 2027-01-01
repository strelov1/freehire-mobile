import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getConfirmEach, listAutoApply } from './autoApplyApi';
import { useAuth } from './authStore';
import { privateKeys } from './queryKeys';
import { ApiError } from './transport';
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
  const running = useRef(false);
  const mounted = useRef(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (action: (signal: AbortSignal, epoch: number) => Promise<void>) => {
      if (!user || running.current) return;
      const owner = { userId: user.id, sessionEpoch };
      if (!isOwnerCurrent(owner)) return;
      const transport = createPrivateMutation(owner);
      running.current = true;
      setPending(true);
      setError(null);
      try {
        await action(transport.signal, sessionEpoch);
      } catch (cause) {
        if (!transport.signal.aborted && isOwnerCurrent(owner)) setError(autoApplyError(cause));
      }
      transport.release();
      if (isOwnerCurrent(owner)) {
        // Re-read before the button wakes, so it never offers to start twice.
        await queryClient.invalidateQueries({ queryKey: privateKeys.autoApply(owner.userId) });
      }
      running.current = false;
      if (isOwnerCurrent(owner)) setPending(false);
    },
    [user, sessionEpoch, isOwnerCurrent, createPrivateMutation, queryClient],
  );

  /** Opens the conversation an attempt is reviewed and finished in — unless the
   *  reader has left the screen that asked while it was loading. */
  const openChat = useCallback(
    (slug: string) =>
      run(async (signal, epoch) => {
        const session = await assistantApi(epoch).applyChat(slug, signal);
        if (signal.aborted || !mounted.current) return;
        router.push({ pathname: '/assistant/[id]', params: { id: session.id } });
      }),
    [run],
  );

  return { run, openChat, pending, error };
}
