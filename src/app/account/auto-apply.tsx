import { router } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';

import { AppSymbol } from '@/components/AppSymbol';
import { getColors, Radius, Space } from '@/constants/freehire';
import { AUTO_APPLY_STATUS } from '@/lib/autoApply';
import { setConfirmEach } from '@/lib/autoApplyApi';
import { useAuth } from '@/lib/authStore';
import { formatDate } from '@/lib/format';
import { privateKeys } from '@/lib/queryKeys';
import { useAutoApplyList, useConfirmEach, useIsPro, useOwnedAction } from '@/lib/useAutoApply';

/**
 * Every current automatic application and the submissions of the last 30 days,
 * with the one setting that decides whether they wait for approval. The port of
 * the web's AutoApplyList.
 */
export default function AutoApplyScreen() {
  const c = getColors(useColorScheme());
  const { user } = useAuth();
  const isPro = useIsPro();
  const queryClient = useQueryClient();
  const list = useAutoApplyList();
  const confirmEach = useConfirmEach();
  const { run, openChat, pending, error } = useOwnedAction();

  function refresh() {
    void list.refetch();
    void confirmEach.refetch();
  }

  function toggle(next: boolean) {
    if (!user) return;
    void run(async (signal, epoch) => {
      const saved = await setConfirmEach(next, epoch, signal);
      if (!signal.aborted) queryClient.setQueryData(privateKeys.autoApplySettings(user.id), saved);
    });
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: c.background }]}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
          style={styles.back}>
          <AppSymbol name="chevron.left" tintColor={c.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: c.foreground }]}>Auto-apply</Text>
      </View>

      {!isPro ? (
        <Text style={[styles.notice, { color: c.mutedForeground }]}>
          Auto-apply is part of freehire Pro.
        </Text>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={list.isRefetching} onRefresh={refresh} tintColor={c.brandStrong} />
          }>
          <View style={[styles.setting, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={styles.fill}>
              <Text style={[styles.rowTitle, { color: c.foreground }]}>Confirm every application</Text>
              <Text style={[styles.detail, { color: c.mutedForeground }]}>
                Off: an application is sent as soon as it’s ready if the form asks nothing only you can
                answer. On: each one waits for your OK.
              </Text>
              {confirmEach.isError ? (
                <Text style={[styles.detail, { color: c.destructive }]}>
                  Couldn’t load this setting. Pull to retry.
                </Text>
              ) : null}
            </View>
            <Switch
              accessibilityLabel="Confirm every application"
              value={confirmEach.data ?? false}
              disabled={confirmEach.data === undefined || pending}
              onValueChange={toggle}
              trackColor={{ true: c.brand }}
            />
          </View>

          {error ? (
            <Text accessibilityRole="alert" style={{ color: c.destructive }}>
              {error}
            </Text>
          ) : null}

          {list.isPending ? <ActivityIndicator color={c.brandStrong} style={styles.notice} /> : null}
          {list.isError ? (
            <Pressable accessibilityRole="button" onPress={refresh}>
              <Text style={[styles.notice, { color: c.destructive }]}>
                Couldn’t load your automatic applications. Tap to retry.
              </Text>
            </Pressable>
          ) : null}
          {list.data?.length === 0 ? (
            <Text style={[styles.notice, { color: c.mutedForeground }]}>
              No automatic applications yet. Start one from a job.
            </Text>
          ) : null}

          {list.data?.map((item) => (
            <Pressable
              key={item.job_slug}
              accessibilityRole="button"
              disabled={pending}
              onPress={() => void openChat(item.job_slug)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? c.accent : c.card, borderColor: c.border },
              ]}>
              <Text style={[styles.rowTitle, { color: c.foreground }]}>{item.title}</Text>
              <Text style={[styles.detail, { color: c.mutedForeground }]}>
                {item.company || 'Unknown company'}
              </Text>
              <Text style={[styles.status, { color: c.brandStrong }]}>
                {AUTO_APPLY_STATUS[item.status]?.label ?? item.status}
              </Text>
              <Text style={[styles.detail, { color: c.mutedForeground }]}>
                {AUTO_APPLY_STATUS[item.status]?.detail}
              </Text>
              <Text style={[styles.detail, { color: c.mutedForeground }]}>
                {formatDate(item.last_activity_at)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.sm },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  content: { padding: Space.lg, gap: Space.md },
  setting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Space.lg,
  },
  row: { borderWidth: 1, borderRadius: Radius.xl, padding: Space.lg, gap: Space.xs },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  status: { fontSize: 13, fontWeight: '600', marginTop: Space.xs },
  detail: { fontSize: 13, lineHeight: 18 },
  notice: { padding: Space.xl, textAlign: 'center', fontSize: 15 },
});
