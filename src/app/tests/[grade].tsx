import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { freeActivitiesPerDay } from '@/config/firebase';
import { useAuth } from '@/lib/auth';
import { useBilling } from '@/lib/billing';
import { useEntitlement } from '@/lib/entitlement';
import { isRequestCancelled, requestErrorMessage } from '@/lib/network';
import { parseGrade } from '@/lib/params';
import {
  downloadOfflinePack,
  fetchPapers,
  remainingLabel,
  revalidateOfflinePack,
  removeOfflinePack,
  subjectStyle,
  type CachedPack,
  type TestPaperSummary,
} from '@/lib/testSeries';
import { classInfo, colors, shadow } from '@/theme';

export default function TestPapersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  const info = classInfo[grade];
  const { user } = useAuth();
  const { priceFor } = useBilling();
  const classPrice = priceFor('family_annual');
  const { isClassUnlocked } = useEntitlement();
  const unlocked = isClassUnlocked(grade);

  const [papers, setPapers] = useState<TestPaperSummary[]>([]);
  const [cached, setCached] = useState<CachedPack | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [offlineOnly, setOfflineOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadController = useRef<AbortController | null>(null);
  const downloadController = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!unlocked) {
      setLoading(false);
      return;
    }
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setError(null);
    setLoading(true);
    const uid = user?.uid ?? '';
    let offline: CachedPack | null = null;

    try {
      offline = await revalidateOfflinePack(grade, uid, controller.signal);
      if (controller.signal.aborted) return;
      setCached(offline);

      const cloudPapers = await fetchPapers(grade, controller.signal);
      if (controller.signal.aborted) return;
      setPapers(cloudPapers);
      setOfflineOnly(false);
    } catch (loadError) {
      if (isRequestCancelled(loadError) || controller.signal.aborted) return;
      if (offline) {
        setCached(offline);
        setPapers(
          offline.pack.papers.map((paper) => ({
            ...paper,
            questionCount: paper.questions.length,
          })),
        );
        setOfflineOnly(true);
      } else {
        setError(requestErrorMessage(loadError, 'Could not load the test papers.'));
        setPapers([]);
      }
    } finally {
      if (loadController.current === controller) {
        loadController.current = null;
        setLoading(false);
      }
    }
  }, [grade, unlocked, user?.uid]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        loadController.current?.abort();
        loadController.current = null;
      };
    }, [load]),
  );

  const cancelLoad = () => {
    loadController.current?.abort();
    loadController.current = null;
    setLoading(false);
    setError('Loading cancelled. Tap Retry to try again.');
  };

  const cancelDownload = () => {
    downloadController.current?.abort();
    downloadController.current = null;
    setDownloading(false);
    setError('Download cancelled.');
  };

  const download = async () => {
    downloadController.current?.abort();
    const controller = new AbortController();
    downloadController.current = controller;
    setError(null);
    setDownloading(true);
    try {
      const pack = await downloadOfflinePack(grade, controller.signal);
      if (controller.signal.aborted) return;
      setCached(pack);
      Alert.alert(
        'Saved for offline 🎉',
        `${pack.pack.papers.length} papers are on this device for ${remainingLabel(
          pack.remainingMs,
        )}. They open without a connection until then.`,
      );
      await load();
    } catch (downloadError) {
      if (isRequestCancelled(downloadError) || controller.signal.aborted) return;
      setError(requestErrorMessage(downloadError, 'Could not download the papers.'));
    } finally {
      if (downloadController.current === controller) {
        downloadController.current = null;
        setDownloading(false);
      }
    }
  };

  const remove = () => {
    Alert.alert(
      'Remove downloaded papers?',
      'The papers will still be available online whenever you have a connection.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await removeOfflinePack(grade);
              setCached(null);
              await load();
            })();
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <TopBar
        title="Test papers"
        subtitle={`${info.name} · fetched from the cloud`}
        accent={info.color}
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={[styles.banner, { backgroundColor: info.soft, borderColor: info.color }]}>
            <Text style={styles.bannerEmoji}>📝</Text>
            <View style={styles.bannerText}>
              <Text style={[styles.bannerTitle, { color: info.color }]}>
                Practise like a test
              </Text>
              <Text style={styles.bannerSub}>
                Ten questions per paper, checked as you go. New papers arrive from the server —
                no update needed.
              </Text>
            </View>
          </View>

          {!unlocked ? (
            <View style={styles.card}>
              <Text style={styles.cardEmoji}>🔒</Text>
              <Text style={styles.cardTitle}>{info.name} access needed</Text>
              <Text style={styles.cardBody}>
                {`Test papers and offline downloads are included with a paid plan${classPrice ? ` (Family Pass ${classPrice})` : ''}. The 3-day trial keeps ${freeActivitiesPerDay} activities a day.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Unlock ${info.name} in Google Play`}
                onPress={() => router.push(`/paywall?grade=${grade}`)}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              >
                <Text style={styles.primaryText}>
                  Unlock {info.name}{classPrice ? ` · ${classPrice}` : ''}
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={[styles.offlineCard, cached && styles.offlineCardActive]}>
                <Text style={styles.offlineEmoji}>{cached ? '📥' : '☁️'}</Text>
                <View style={styles.offlineText}>
                  <Text style={styles.offlineTitle}>
                    {cached ? 'Saved for offline' : 'Download for offline'}
                  </Text>
                  <Text style={styles.offlineSub}>
                    {cached
                      ? `${cached.pack.papers.length} papers · ${remainingLabel(cached.remainingMs)}`
                      : 'All papers in this class, usable without a connection for 7 days.'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={cached ? 'Refresh offline papers' : 'Download papers'}
                  disabled={downloading}
                  onPress={download}
                  style={({ pressed }) => [
                    styles.downloadButton,
                    (pressed || downloading) && styles.pressed,
                  ]}
                >
                  {downloading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.downloadText}>{cached ? 'Refresh' : 'Download'}</Text>
                  )}
                </Pressable>
                {downloading ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel the offline download"
                    onPress={cancelDownload}
                    style={({ pressed }) => [styles.cancelLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                ) : null}
              </View>

              {cached ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove downloaded papers"
                  onPress={remove}
                  style={({ pressed }) => [styles.removeLink, pressed && styles.pressed]}
                >
                  <Text style={styles.removeText}>Remove download</Text>
                </Pressable>
              ) : null}

              {offlineOnly ? (
                <View style={styles.notice}>
                  <Text style={styles.noticeText}>
                    You are offline. Showing the papers downloaded on this device.
                  </Text>
                </View>
              ) : null}

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.error}>{error}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Try loading the papers again"
                    onPress={() => void load()}
                    style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
                  >
                    <Text style={styles.retryText}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}

              {loading ? (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.ink} />
                  <Text style={styles.loadingText}>Loading papers…</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel loading papers"
                    onPress={cancelLoad}
                    style={({ pressed }) => [styles.cancelLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                </View>
              ) : papers.length === 0 && !error ? (
                <View style={styles.card}>
                  <Text style={styles.cardEmoji}>🗂️</Text>
                  <Text style={styles.cardTitle}>No papers yet</Text>
                  <Text style={styles.cardBody}>
                    The owner has not published papers for {info.name} yet. Check back soon.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.sectionTitle}>Papers</Text>
                  {papers.map((paper) => {
                    const style = subjectStyle(paper.subject);
                    return (
                      <Pressable
                        key={paper.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${paper.title}, ${paper.questionCount} questions`}
                        onPress={() => router.push(`/test/${paper.id}?grade=${grade}`)}
                        style={({ pressed }) => [styles.paperCard, pressed && styles.pressed]}
                      >
                        <View style={[styles.paperIcon, { backgroundColor: style.soft }]}>
                          <Text style={styles.paperEmoji}>{style.emoji}</Text>
                        </View>
                        <View style={styles.paperText}>
                          <Text style={styles.paperTitle}>{paper.title}</Text>
                          <Text style={styles.paperSub}>{paper.description}</Text>
                          <Text style={styles.paperMeta}>
                            {paper.questionCount} questions · {paper.durationMinutes} min
                          </Text>
                        </View>
                        <Text style={[styles.paperChevron, { color: style.color }]}>›</Text>
                      </Pressable>
                    );
                  })}
                </>
              )}

              <Text style={styles.footer}>
                Papers are stored on kalquira&apos;s server. Offline copies are tied to your
                account and expire automatically.
              </Text>
            </>
          )}
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: 4,
    paddingBottom: 30,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 16,
  },
  bannerEmoji: {
    fontSize: 40,
  },
  bannerText: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  bannerSub: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 3,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
    ...shadow,
  },
  cardEmoji: {
    fontSize: 30,
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
  },
  cardBody: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 5,
    marginBottom: 14,
  },
  primary: {
    backgroundColor: colors.primary,
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  offlineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 8,
  },
  offlineCardActive: {
    borderColor: colors.good,
    backgroundColor: colors.goodSoft,
  },
  offlineEmoji: {
    fontSize: 26,
  },
  offlineText: {
    flex: 1,
  },
  offlineTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
  },
  offlineSub: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 2,
  },
  downloadButton: {
    minWidth: 88,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.good,
    alignItems: 'center',
  },
  downloadText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  removeLink: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    marginBottom: 8,
  },
  removeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    textDecorationLine: 'underline',
  },
  notice: {
    backgroundColor: colors.goldSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  errorBox: {
    alignItems: 'center',
    marginBottom: 10,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
  },
  retry: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: colors.ink,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  cancelLink: {
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignSelf: 'center',
  },
  cancelText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.bad,
    textDecorationLine: 'underline',
  },
  loading: {
    alignItems: 'center',
    paddingVertical: 30,
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: colors.muted,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 12,
    marginBottom: 10,
  },
  paperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 10,
    ...shadow,
  },
  paperIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperEmoji: {
    fontSize: 24,
  },
  paperText: {
    flex: 1,
  },
  paperTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
  },
  paperSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  paperMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 5,
  },
  paperChevron: {
    fontSize: 26,
    fontWeight: '800',
    marginRight: 2,
  },
  footer: {
    fontSize: 11,
    lineHeight: 17,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 16,
  },
  pressed: {
    opacity: 0.75,
  },
});
