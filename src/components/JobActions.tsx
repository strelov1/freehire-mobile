import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { ConfirmationModal } from '@/components/ConfirmationModal';
import { getColors, Radius, Space } from '@/constants/freehire';
import { autoApplyButton, startConfirmation } from '@/lib/autoApply';
import type { Job } from '@/lib/types';
import { useAutoApplyList, useConfirmEach, useIsPro, useOwnedAction } from '@/lib/useAutoApply';

/**
 * The job screen's pinned actions. Auto-apply leads where it is on offer, and the
 * posting itself opens in an in-app browser; where there is neither, there is no
 * footer at all.
 */
export function JobActions({ job }: { job: Job }) {
  const c = getColors(useColorScheme());
  const isPro = useIsPro();
  const attempts = useAutoApplyList();
  const settings = useConfirmEach();
  const { openChat, start, pending, error } = useOwnedAction();
  const [confirming, setConfirming] = useState(false);

  const status = attempts.data?.find((a) => a.job_slug === job.public_slug)?.status;
  const offered = autoApplyButton({ job, status, isPro });
  // "Auto-apply" is only true once the list has said there is no attempt.
  const button = attempts.data ? offered : null;
  const unchecked = !!offered && !attempts.data && attempts.isError;
  const postingLink = job.apply_url || job.url;

  if (!button && !unchecked && !postingLink) return null;

  // The question goes with the offer: a session that expired or a changed account
  // must not leave it on screen.
  if (confirming && button?.action !== 'start') setConfirming(false);

  const quiet = button?.action === 'none';
  const disabled = pending || quiet;

  function press() {
    if (button?.action !== 'start') return void openChat(job.public_slug);
    // The dialog promises what happens next, so it must not rest on an old setting.
    void settings.refetch();
    setConfirming(true);
  }

  function confirm() {
    setConfirming(false);
    void start(job.public_slug);
  }

  return (
    <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.background }]}>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.note, { color: c.destructive }]}>
          {error}
        </Text>
      ) : null}
      {unchecked ? (
        <Pressable accessibilityRole="button" onPress={() => void attempts.refetch()}>
          <Text style={[styles.note, { color: c.mutedForeground }]}>
            Couldn’t check auto-apply. Tap to retry.
          </Text>
        </Pressable>
      ) : null}
      {button ? (
        <Pressable
          onPress={press}
          disabled={disabled}
          accessibilityRole="button"
          // The spinner replaces the words, not the name.
          accessibilityLabel={button.label}
          accessibilityState={{ disabled, busy: pending }}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: quiet ? c.muted : c.brand },
            pressed && styles.pressed,
          ]}>
          {pending ? (
            <ActivityIndicator color={c.brandForeground} />
          ) : (
            <Text style={[styles.text, { color: quiet ? c.mutedForeground : c.brandForeground }]}>
              {button.label}
            </Text>
          )}
        </Pressable>
      ) : null}
      {postingLink ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => WebBrowser.openBrowserAsync(postingLink)}
          style={({ pressed }) => [
            styles.button,
            button?.leads
              ? [styles.outline, { borderColor: c.border }]
              : { backgroundColor: c.brand },
            pressed && styles.pressed,
          ]}>
          <Text style={[styles.text, { color: button?.leads ? c.foreground : c.brandForeground }]}>
            {button?.leads ? 'Apply on company site' : 'Show →'}
          </Text>
        </Pressable>
      ) : null}
      <ConfirmationModal
        visible={confirming}
        title="Apply automatically?"
        message={startConfirmation(
          job.company,
          settings.isFetching || settings.isError ? undefined : settings.data,
        )}
        confirmText="Auto-apply"
        confirmVariant="primary"
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    paddingBottom: Space.sm,
    gap: Space.sm,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  button: {
    borderRadius: Radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  outline: {
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.85,
  },
  text: {
    fontSize: 16,
    fontWeight: '700',
  },
});
