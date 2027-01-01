import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { ConfirmationModal } from '@/components/ConfirmationModal';
import { getColors, Radius, Space } from '@/constants/freehire';
import { autoApplyButton, startConfirmation } from '@/lib/autoApply';
import { startAutoApply } from '@/lib/autoApplyApi';
import type { Job } from '@/lib/types';
import { useAutoApplyList, useConfirmEach, useIsPro, useOwnedAction } from '@/lib/useAutoApply';

/**
 * The job screen's auto-apply button. Renders nothing where auto-apply is not on
 * offer, so the screen's own apply button keeps the footer to itself.
 */
export function AutoApplyBar({ job }: { job: Job }) {
  const c = getColors(useColorScheme());
  const isPro = useIsPro();
  const { data: attempts, isPending: listPending, isError: listFailed } = useAutoApplyList();
  const { data: confirmEach } = useConfirmEach();
  const { run, openChat, pending, error } = useOwnedAction();
  const [confirming, setConfirming] = useState(false);
  const listed = attempts?.find((a) => a.job_slug === job.public_slug)?.status;
  const button = autoApplyButton({ job, listed, isPro });

  // "Auto-apply" is only true once the list has said there is no attempt yet.
  if (!button || (listPending && !listFailed)) return null;

  const disabled = pending || button.action === 'none';

  function press() {
    if (button?.action === 'start') setConfirming(true);
    else void openChat(job.public_slug);
  }

  function start() {
    setConfirming(false);
    void run((signal, epoch) => startAutoApply(job.public_slug, epoch, signal));
  }

  return (
    <View style={styles.wrap}>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: c.destructive }]}>
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={press}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: button.action === 'none' ? c.muted : c.brand },
          pressed && { opacity: 0.85 },
        ]}>
        {pending ? (
          <ActivityIndicator color={c.brandForeground} />
        ) : (
          <Text
            style={[
              styles.text,
              { color: button.action === 'none' ? c.mutedForeground : c.brandForeground },
            ]}>
            {button.label}
          </Text>
        )}
      </Pressable>
      <ConfirmationModal
        visible={confirming}
        title="Apply automatically?"
        message={startConfirmation(job.company, confirmEach)}
        confirmText="Auto-apply"
        confirmVariant="primary"
        onConfirm={start}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Space.sm,
  },
  error: {
    fontSize: 13,
    lineHeight: 18,
  },
  button: {
    borderRadius: Radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  text: {
    fontSize: 16,
    fontWeight: '700',
  },
});
