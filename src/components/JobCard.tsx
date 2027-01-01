import { router } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { memo, useMemo, useRef, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type AccessibilityActionEvent,
  type ViewStyle,
} from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { AppSymbol } from '@/components/AppSymbol';
import { CompanyLogo } from '@/components/CompanyLogo';
import { RealityBadge } from '@/components/RealityBadge';
import { getColors, Radius, Space, withAlpha } from '@/constants/freehire';
import { useAuth } from '@/lib/authStore';
import { useDismissedJobs } from '@/lib/useDismissedJobs';
import {
  MAX_FLAGS,
  cardLines,
  cardLocation,
  cardSource,
  countryFlag,
  countryName,
  credentialLabels,
  skillLabel,
} from '@/lib/cardFacts';
import { apiBase } from '@/lib/config';
import { blurb, formatCount, formatSalary } from '@/lib/format';
import { computeClientMatch } from '@/lib/jobMatch';
import { freshnessBadges, realityBadge } from '@/lib/reality';
import type { Job } from '@/lib/types';
import { useProfile } from '@/lib/useProfile';
import { useSavedJobs } from '@/lib/useSavedJobs';

const MAX_SKILLS = 5;
// Wide enough for one icon at a comfortable touch size — a deliberate swipe
// (not an accidental scroll-drag) is needed to cross it, matching the width
// of the revealed action panel so the row never "half opens".
const SWIPE_THRESHOLD = 88;

/** One swipe-revealed action — a neutral panel with only the icon carrying
 *  color, not a full-bleed fill. Used for both the save and hide panels,
 *  which differ only in tint, icon, label, and handler. */
function SwipeAction({
  tint,
  background,
  icon,
  label,
  onPress,
}: {
  tint: string;
  background: string;
  icon: SFSymbol | string;
  label: string;
  onPress: () => void;
}) {
  return (
    <View style={[styles.actionPanel, { backgroundColor: background }]}>
      <Pressable
        onPress={onPress}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <AppSymbol name={icon} size={22} tintColor={tint} />
      </Pressable>
    </View>
  );
}

/** One of the card's corner buttons. */
function CornerButton({
  icon,
  label,
  tint,
  background,
  onPress,
}: {
  icon: SFSymbol | string;
  label: string;
  tint: string;
  background?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.cornerButton,
        background ? { backgroundColor: background } : null,
        pressed && { opacity: 0.5 },
      ]}>
      <AppSymbol name={icon} size={17} tintColor={tint} />
    </Pressable>
  );
}

/** The card's corner actions, beside the company rail or, without one, the
 *  title. */
function CardActions({
  saved,
  onHide,
  onSave,
  onShare,
  style,
}: {
  saved: boolean;
  onHide: () => void;
  onSave: () => void;
  onShare: () => void;
  style?: ViewStyle;
}) {
  const c = getColors(useColorScheme());
  return (
    <View style={[styles.corner, style]}>
      <CornerButton icon="eye.slash" label="Hide this job" tint={c.mutedForeground} onPress={onHide} />
      <CornerButton
        icon={saved ? 'bookmark.fill' : 'bookmark'}
        label={saved ? 'Remove bookmark' : 'Save job'}
        tint={saved ? c.brand : c.mutedForeground}
        background={saved ? withAlpha(c.brand, 0.1) : undefined}
        onPress={onSave}
      />
      <CornerButton icon="square.and.arrow.up" label="Share job" tint={c.mutedForeground} onPress={onShare} />
    </View>
  );
}

/**
 * Single source of truth for how a job appears in the feed — the mobile port of
 * the web's JobRow. The whole card is pressable: tapping pushes the job-detail
 * screen (`/jobs/[slug]`), where the "Show" CTA opens the original posting.
 * Layout follows the web's reading order: company rail (with the actions in the
 * corner) → title → signals, facts and pay → geography → blurb → skills →
 * source → profile match. `hideCompany` drops the rail on the employer's own
 * screen.
 *
 * Wrapped in `memo` because the feed re-renders on every page append; a card only
 * needs to re-render when its `job` identity changes.
 */
export const JobCard = memo(function JobCard({
  job,
  hideCompany = false,
  children,
}: {
  job: Job;
  hideCompany?: boolean;
  children?: ReactNode;
}) {
  const scheme = useColorScheme();
  const c = getColors(scheme);
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const { isSaved, toggle: toggleSaved } = useSavedJobs();
  const { hide } = useDismissedJobs();
  const swipeRef = useRef<SwipeableMethods>(null);
  const saved = isSaved(job.public_slug);
  // The web's `border-border/70`. The dark border is translucent already, and
  // `withAlpha` replaces an alpha rather than scaling it.
  const softBorder = scheme === 'dark' ? c.border : withAlpha(c.border, 0.7);

  // Derived display strings — memoized so scrolling doesn't re-run the HTML strip.
  const { geoTags, metaFacts } = useMemo(() => cardLines(job, { hideCompany }), [job, hideCompany]);
  const place = useMemo(
    () => cardLocation(job.location, job.countries?.slice(0, MAX_FLAGS)),
    [job.location, job.countries],
  );
  // The public view count. Zero renders nothing: "0 views" reads as a dead
  // posting rather than a new one.
  const views = job.view_count ?? 0;
  const fresh = useMemo(
    () => freshnessBadges(job.posted_at, job.reality, job.applied_count ?? 0, job.closed_at),
    [job.posted_at, job.reality, job.applied_count, job.closed_at],
  );
  const text = useMemo(() => blurb(job), [job]);
  const salary = useMemo(() => formatSalary(job.enrichment, 'compact'), [job.enrichment]);
  const source = useMemo(() => cardSource(job), [job]);
  const credentials = hideCompany ? [] : credentialLabels(job.collections);
  const skills = job.skills ?? [];
  const shownSkills = skills.slice(0, MAX_SKILLS);
  const extraSkills = skills.length - MAX_SKILLS;
  const countries = job.countries ?? [];
  const moreCountries = countries.length - MAX_FLAGS;
  const directApply = job.direct_apply === true && !job.closed_at;
  const hasSignals =
    directApply || !!job.reality || fresh.length > 0 || metaFacts.length > 0 || !!salary || credentials.length > 0;

  // A match needs a signed-in viewer with a non-empty profile skill list AND a
  // job that lists skills. Anyone else gets neutral chips and no bar: the web
  // dropped the blurred teaser from its cards, where a feed of blurred grey read
  // as a page that failed to load. The job's own screen still teases.
  const profileSkills = profile?.skills ?? [];
  const hasMatch = !!user && profileSkills.length > 0 && skills.length > 0;
  const match = hasMatch ? computeClientMatch(skills, profileSkills) : null;
  const haveSet = hasMatch ? new Set(profileSkills.map((s) => s.toLowerCase())) : null;

  function open() {
    router.push(`/jobs/${job.public_slug}`);
  }

  function share() {
    const url = `${apiBase}/jobs/${job.public_slug}`;
    // iOS shares `url` as a link; Android reads only `message`.
    void Share.share(
      Platform.OS === 'ios'
        ? { url, message: `${job.title} at ${job.company}` }
        : { message: `${job.title} at ${job.company}\n${url}` },
    );
  }

  // `direction` names which side's action panel opened (RNGH's own vocabulary:
  // `renderLeftActions`/swiping the row RIGHT → 'left'; `renderRightActions`/
  // swiping LEFT → 'right') — not the swipe direction itself. Fires the instant
  // a swipe crosses SWIPE_THRESHOLD and settles open, so a single continuous
  // swipe commits, matching "swipe right to hide, swipe left to save" as one
  // gesture rather than a reveal-then-tap two-step. The revealed action
  // button's own onPress calls this too (same handler), so a VoiceOver/Switch
  // Control activation of the button works identically.
  function commit(direction: 'left' | 'right') {
    if (!user) {
      router.push('/auth');
    } else if (direction === 'left') {
      hide(job.public_slug);
    } else {
      toggleSaved(job.public_slug, saved);
    }
    swipeRef.current?.close();
  }

  const saveLabel = saved ? 'Remove bookmark' : 'Save job';

  // The card is one accessible element, which swallows its corner buttons, so
  // VoiceOver and TalkBack reach them as the card's own actions.
  function onAccessibilityAction({ nativeEvent }: AccessibilityActionEvent) {
    if (nativeEvent.actionName === 'save') commit('right');
    else if (nativeEvent.actionName === 'hide') commit('left');
    else if (nativeEvent.actionName === 'share') share();
    else if (nativeEvent.actionName === 'activate') open();
  }

  return (
    <Swipeable
      ref={swipeRef}
      leftThreshold={SWIPE_THRESHOLD}
      rightThreshold={SWIPE_THRESHOLD}
      onSwipeableOpen={commit}
      renderLeftActions={() => (
        <SwipeAction
          tint={c.destructive}
          background={c.card}
          icon="eye.slash.fill"
          label="Hide this job"
          onPress={() => commit('left')}
        />
      )}
      renderRightActions={() => (
        <SwipeAction
          tint={c.brandStrong}
          background={c.card}
          icon={saved ? 'bookmark.slash.fill' : 'bookmark.fill'}
          label={saved ? 'Remove bookmark' : 'Save job'}
          onPress={() => commit('right')}
        />
      )}>
      <Pressable
        onPress={open}
        accessibilityActions={[
          { name: 'activate' },
          { name: 'save', label: saveLabel },
          { name: 'hide', label: 'Hide this job' },
          { name: 'share', label: 'Share job' },
        ]}
        onAccessibilityAction={onAccessibilityAction}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: c.card, borderColor: softBorder },
          pressed && { backgroundColor: c.accent, borderColor: c.brand },
        ]}>
        {/* Company rail — a quiet eyebrow that yields to the title — with the
            card's actions riding its corner. */}
        {hideCompany ? null : (
          <View style={styles.headerRow}>
            <CompanyLogo name={job.company || '?'} size={24} />
            <Text
              numberOfLines={1}
              onPress={
                job.company_slug
                  ? () =>
                      router.push({ pathname: '/companies/[slug]', params: { slug: job.company_slug! } })
                  : undefined
              }
              style={[styles.company, { color: c.mutedForeground }]}>
              {job.company || 'Unknown company'}
            </Text>
            {views > 0 ? (
              <>
                <Text style={[styles.meta, { color: c.mutedForeground }]}>·</Text>
                <View
                  accessible
                  accessibilityLabel={`${views.toLocaleString('en-US')} views`}
                  style={styles.inline}>
                  <AppSymbol name="eye" size={13} tintColor={c.mutedForeground} />
                  <Text style={[styles.meta, { color: c.mutedForeground }]}>{formatCount(views)}</Text>
                </View>
              </>
            ) : null}
            <View style={styles.spacer} />
            <CardActions
              saved={saved}
              onHide={() => commit('left')}
              onSave={() => commit('right')}
              onShare={share}
            />
          </View>
        )}

        <View style={hideCompany ? styles.titleRow : null}>
          <Text
            numberOfLines={2}
            style={[styles.title, !hideCompany && styles.titleBelowRail, { color: c.foreground }]}>
            {job.title}
          </Text>
          {hideCompany ? (
            <CardActions
              saved={saved}
              onHide={() => commit('left')}
              onSave={() => commit('right')}
              onShare={share}
              style={styles.cornerBesideTitle}
            />
          ) : null}
        </View>

        {/* Signals first — a warning that a posting may not be real outranks a
            note that it is new — then the facts and pay as one line of quiet
            text, and the employer's visa licences. */}
        {hasSignals ? (
          <View style={styles.signalRow}>
            {directApply ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: c.brandMuted, borderColor: withAlpha(c.brand, 0.3) },
                ]}>
                <AppSymbol name="checkmark.seal" size={13} tintColor={c.brandStrong} />
                <Text style={[styles.badgeText, { color: c.brandStrong }]}>Only on freehire</Text>
              </View>
            ) : null}
            <RealityBadge reality={job.reality} postedAt={job.posted_at} plain />
            {fresh.map((label) => (
              <Text key={label} style={[styles.fresh, { color: c.foreground }]}>
                {label}
              </Text>
            ))}
            {metaFacts.length > 0 || salary ? (
              <Text style={[styles.facts, { color: c.mutedForeground }]}>
                {fresh.length > 0 || realityBadge(job.reality)?.tone === 'muted' ? '· ' : ''}
                {metaFacts.join(' · ')}
                {salary ? (
                  <Text>
                    {metaFacts.length > 0 ? ' · ' : ''}
                    <Text style={[styles.salary, { color: c.foreground }]}>{salary}</Text>
                  </Text>
                ) : null}
              </Text>
            ) : null}
            {credentials.map((label) => (
              <Text key={label} style={[styles.facts, { color: c.mutedForeground }]}>
                {label}
              </Text>
            ))}
          </View>
        ) : null}

        {/* Where: arrangement, the eligible countries' flags, then the city the
            flags do not name. */}
        {geoTags.length > 0 || countries.length > 0 || place ? (
          <View style={styles.geoRow}>
            {geoTags.length > 0 ? (
              <Text style={[styles.facts, { color: c.mutedForeground }]}>{geoTags.join(' · ')}</Text>
            ) : null}
            {countries.length > 0 ? (
              <View
                accessible
                accessibilityLabel={countries.map(countryName).join(', ')}
                style={styles.inline}>
                <Text style={styles.flags}>{countries.slice(0, MAX_FLAGS).map(countryFlag).join(' ')}</Text>
                {countries.length === 1 ? (
                  <Text style={[styles.facts, { color: c.mutedForeground }]}>
                    {countryName(countries[0]!)}
                  </Text>
                ) : null}
                {moreCountries > 0 ? (
                  <Text style={[styles.facts, { color: c.mutedForeground }]}>+{moreCountries}</Text>
                ) : null}
              </View>
            ) : null}
            {place ? (
              <View style={[styles.inline, styles.place]}>
                <AppSymbol name="mappin" size={13} tintColor={c.mutedForeground} />
                <Text numberOfLines={1} style={[styles.facts, styles.shrink, { color: c.mutedForeground }]}>
                  {place}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {text ? (
          <Text numberOfLines={2} style={[styles.blurb, { color: c.mutedForeground }]}>
            {text}
          </Text>
        ) : null}

        {/* A held skill is tinted; one the viewer lacks stays a plain outline —
            a gap is not an error. */}
        {shownSkills.length > 0 ? (
          <View style={styles.skills}>
            {shownSkills.map((skill) => {
              const have = haveSet?.has(skill.toLowerCase()) === true;
              return (
                <View
                  key={skill}
                  style={[
                    styles.badge,
                    styles.skill,
                    have
                      ? { backgroundColor: c.brandMuted, borderColor: c.brandMuted }
                      : { borderColor: c.border },
                  ]}>
                  <Text
                    numberOfLines={1}
                    style={[styles.badgeText, { color: have ? c.brandStrong : c.mutedForeground }]}>
                    {skillLabel(skill)}
                  </Text>
                </View>
              );
            })}
            {extraSkills > 0 ? (
              <Text style={[styles.meta, { color: c.mutedForeground }]}>+{extraSkills} skills</Text>
            ) : null}
          </View>
        ) : null}

        {source ? (
          <View style={[styles.badge, styles.source, { borderColor: softBorder, backgroundColor: c.background }]}>
            <CompanyLogo name={source.label} domain={source.domain} size={14} />
            <Text numberOfLines={1} style={[styles.badgeText, styles.shrink, { color: c.mutedForeground }]}>
              {source.label}
            </Text>
            {source.kind ? (
              <Text style={[styles.sourceKind, { color: c.mutedForeground, borderColor: c.border }]}>
                {source.kind}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Profile skill-match strip: brand fill = held, destructive-muted track
            = missing. */}
        {match ? (
          <View style={[styles.matchRow, { borderColor: c.border }]}>
            <View style={[styles.matchTrack, { backgroundColor: c.destructiveMuted }]}>
              <View style={[styles.matchFill, { backgroundColor: c.brand, width: `${match.percent}%` }]} />
            </View>
            <Text numberOfLines={1} style={[styles.matchLabel, { color: c.mutedForeground }]}>
              {match.percent}% · {match.matched}/{match.total} skills
            </Text>
          </View>
        ) : null}
        {/* Extra content a host screen hangs on the card (the assistant's reasons). */}
        {children}
      </Pressable>
    </Swipeable>
  );
});

const styles = StyleSheet.create({
  card: {
    // Full width of the list, explicitly. Swipeable wraps the card in a view of
    // its own that sizes to content, so without this the card was as wide as its
    // longest line — and the match strip, whose track is `flex: 1` against a
    // fixed-width label, was measured against that instead of the screen. The
    // label printed past the card's edge on exactly the cards whose text ran
    // long.
    width: '100%',
    borderWidth: 1,
    borderRadius: Radius.xl,
    paddingHorizontal: Space.lg,
    paddingVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    // The corner buttons are taller than the logo; pull them back so the rail
    // keeps the logo's height.
    marginVertical: -4,
  },
  company: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  spacer: {
    flex: 1,
  },
  corner: {
    flexDirection: 'row',
    gap: 2,
    marginRight: -6,
  },
  cornerButton: {
    width: 32,
    height: 32,
    borderRadius: Radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.sm,
  },
  /** Centres the buttons on the title's first line when there is no rail. */
  cornerBesideTitle: {
    marginTop: -5,
  },
  title: {
    flexShrink: 1,
    flexGrow: 1,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  titleBelowRail: {
    marginTop: 10,
  },
  signalRow: {
    marginTop: Space.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 6,
    rowGap: 4,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  shrink: {
    flexShrink: 1,
  },
  meta: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  facts: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  fresh: {
    fontSize: 12,
    fontWeight: '600',
  },
  salary: {
    fontWeight: '600',
  },
  geoRow: {
    marginTop: 6,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  flags: {
    fontSize: 14,
  },
  place: {
    maxWidth: 224,
  },
  blurb: {
    marginTop: Space.sm,
    fontSize: 14,
    lineHeight: 20,
  },
  skills: {
    marginTop: Space.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '500',
  },
  skill: {
    maxWidth: 144,
  },
  source: {
    marginTop: Space.sm,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    paddingHorizontal: 6,
  },
  sourceKind: {
    fontSize: 12,
    borderLeftWidth: 1,
    paddingLeft: 6,
  },
  matchRow: {
    marginTop: Space.md,
    paddingTop: 10,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  matchTrack: {
    // `minWidth: 0` so the track can actually give the label its width back. A
    // flex child's default minimum is its content, which is what let the label
    // overflow the card instead of the track shrinking under it.
    flex: 1,
    minWidth: 0,
    height: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  matchFill: {
    height: '100%',
    borderRadius: Radius.pill,
  },
  matchLabel: {
    // Fixed: the label states a figure, so the track beside it gives up the
    // width instead.
    flexShrink: 0,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  actionPanel: {
    width: SWIPE_THRESHOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
