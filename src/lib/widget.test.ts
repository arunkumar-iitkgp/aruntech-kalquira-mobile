import {
  EMPTY_STREAK,
  WIDGET_EMPTY_PROMPT,
  WIDGET_LIMITS,
  WIDGET_SIGNED_OUT_PROMPT,
  fallbackWidgetState,
  formatWidgetState,
  nextStreak,
  parseStreak,
  parseWidgetState,
  serializeWidgetState,
  shiftDay,
  summarizeToday,
} from '@/lib/widget';

const NOW = 1_700_000_000_000;

describe('formatWidgetState', () => {
  it('formats the active prompt, streak and progress', () => {
    const state = formatWidgetState({
      loggedIn: true,
      grade: 3,
      lastActivity: { grade: 3, activity: 'addition' },
      todayActivities: 2,
      todayStars: 4,
      totalStars: 40,
      streak: 3,
      now: NOW,
    });

    expect(state).toMatchObject({
      version: 1,
      title: 'kalquira · Class 3',
      prompt: 'Addition · Class 3',
      streak: '🔥 3-day streak',
      progress: '2 activities today · 4 stars',
      cta: 'Continue practice',
      deepLink: 'kalquira:///quiz/3/addition',
      streakDays: 3,
      signedIn: true,
      updatedAt: NOW,
    });
  });

  it('uses the friendly prompt when the child has not started', () => {
    const state = formatWidgetState({
      loggedIn: true,
      grade: 1,
      lastActivity: null,
      todayActivities: 0,
      todayStars: 0,
      totalStars: 0,
      streak: 0,
      now: NOW,
    });

    expect(state.prompt).toBe(WIDGET_EMPTY_PROMPT);
    expect(state.streak).toBe('Start your streak today');
    expect(state.progress).toBe('No practice yet · 0 stars');
    expect(state.cta).toBe('Start practice');
    expect(state.deepLink).toBe('kalquira:///');
  });

  it('shows a sign-in prompt and no previous child data when logged out', () => {
    const state = formatWidgetState({
      loggedIn: false,
      grade: 2,
      lastActivity: { grade: 2, activity: 'letters' },
      todayActivities: 3,
      todayStars: 9,
      totalStars: 80,
      streak: 7,
      now: NOW,
    });

    expect(state.prompt).toBe(WIDGET_SIGNED_OUT_PROMPT);
    expect(state.streak).toBe('Sign in to keep your streak');
    expect(state.progress).toBe('Sign in to save progress');
    expect(state.cta).toBe('Open Kalquira');
    expect(state.deepLink).toBe('kalquira:///');
    // The native widget uses these for its colour scheme, so a signed-out card
    // must never carry the previous child's streak or look signed in.
    expect(state.streakDays).toBe(0);
    expect(state.signedIn).toBe(false);
    expect(JSON.stringify(state)).not.toContain('Aarav');
  });

  it('keeps a zero streak friendly and points nursery at tracing', () => {
    const state = formatWidgetState({
      loggedIn: true,
      grade: 'nursery',
      lastActivity: null,
      todayActivities: 0,
      todayStars: 0,
      totalStars: 12,
      streak: 0,
      now: NOW,
    });

    expect(state.prompt).toBe('Trace & Write · Nursery');
    expect(state.streak).toBe('Start your streak today');
    expect(state.progress).toBe('No practice today yet · 12 stars earned');
    expect(state.deepLink).toBe('kalquira:///tracing');
  });

  it('uses singular labels for one activity and one star', () => {
    const state = formatWidgetState({
      loggedIn: true,
      grade: 1,
      lastActivity: null,
      todayActivities: 1,
      todayStars: 1,
      totalStars: 1,
      streak: 1,
      now: NOW,
    });

    expect(state.progress).toBe('1 activity today · 1 star');
    expect(state.streak).toBe('🔥 1-day streak');
  });
});

describe('parseWidgetState fallbacks', () => {
  const fallback = fallbackWidgetState(NOW);

  it('falls back for missing, corrupt or empty payloads', () => {
    for (const raw of [null, undefined, '', 'not json', '{', '[]', 'null']) {
      const state = parseWidgetState(raw);
      expect(state.prompt).toBe(fallback.prompt);
      expect(state.deepLink).toBe('kalquira:///');
      expect(state.version).toBe(1);
    }
  });

  it('fills missing fields from the fallback card', () => {
    const state = parseWidgetState(JSON.stringify({ prompt: 'Addition · Class 1' }));
    expect(state.prompt).toBe('Addition · Class 1');
    expect(state.streak).toBe(fallback.streak);
    expect(state.progress).toBe(fallback.progress);
    expect(state.cta).toBe(fallback.cta);
  });

  it('clamps an over-long prompt and strips control characters', () => {
    const long = `Practice\n${'addition '.repeat(40)}`;
    const state = parseWidgetState(JSON.stringify({ prompt: long }));
    expect(state.prompt.length).toBeLessThanOrEqual(WIDGET_LIMITS.prompt);
    expect(state.prompt.endsWith('…')).toBe(true);
    expect(state.prompt).not.toContain('\n');
  });

  it('rejects a deep link that leaves the app', () => {
    const state = parseWidgetState(
      JSON.stringify({
        prompt: 'Addition · Class 1',
        deepLink: 'https://example.com/quiz/1/addition',
      }),
    );
    expect(state.deepLink).toBe('kalquira:///');

    const unsafeScheme = parseWidgetState(
      JSON.stringify({ deepLink: 'evil://hack/quiz' }),
    );
    expect(unsafeScheme.deepLink).toBe('kalquira:///');
  });

  it('clamps a hostile streak value instead of trusting it', () => {
    const high = parseWidgetState(
      JSON.stringify({ prompt: 'Addition · Class 1', streakDays: 1e9, signedIn: true }),
    );
    expect(high.streakDays).toBe(9999);

    const negative = parseWidgetState(
      JSON.stringify({ prompt: 'Addition · Class 1', streakDays: -4 }),
    );
    expect(negative.streakDays).toBe(0);

    const notANumber = parseWidgetState(
      JSON.stringify({ prompt: 'Addition · Class 1', streakDays: '9', signedIn: 'yes' }),
    );
    expect(notANumber.streakDays).toBe(0);
    expect(notANumber.signedIn).toBe(false);
  });

  it('round-trips a serialized state', () => {
    const state = formatWidgetState({
      loggedIn: true,
      grade: 4,
      lastActivity: { grade: 4, activity: 'fractions' },
      todayActivities: 3,
      todayStars: 5,
      totalStars: 90,
      streak: 4,
      now: NOW,
    });
    expect(parseWidgetState(serializeWidgetState(state))).toEqual(state);
  });
});

describe('summarizeToday', () => {
  it('counts only today’s finished activities and stars', () => {
    const summary = summarizeToday(
      {
        1: {
          addition: { stars: 3, plays: 1, day: '2026-11-28' },
          counting: { stars: 0, plays: 1, day: '2026-11-28' },
          shapes: { stars: 3, plays: 2, day: '2026-11-27' },
        },
      },
      '2026-11-28',
    );

    expect(summary).toEqual({ activities: 2, stars: 3 });
  });

  it('handles empty, null and malformed progress', () => {
    expect(summarizeToday(null, '2026-11-28')).toEqual({ activities: 0, stars: 0 });
    expect(summarizeToday({}, '2026-11-28')).toEqual({ activities: 0, stars: 0 });
    expect(
      summarizeToday({ 1: { addition: undefined } }, '2026-11-28'),
    ).toEqual({ activities: 0, stars: 0 });
  });
});

describe('streaks', () => {
  it('starts at one on the first day of practice', () => {
    expect(nextStreak(EMPTY_STREAK, '2026-11-28', true)).toEqual({
      lastDay: '2026-11-28',
      count: 1,
    });
  });

  it('extends on the next day and stays stable within the same day', () => {
    const yesterday = { lastDay: '2026-11-27', count: 4 };
    const today = nextStreak(yesterday, '2026-11-28', true);
    expect(today).toEqual({ lastDay: '2026-11-28', count: 5 });
    expect(nextStreak(today, '2026-11-28', true)).toEqual(today);
  });

  it('restarts after a missed day', () => {
    expect(nextStreak({ lastDay: '2026-11-25', count: 9 }, '2026-11-28', true)).toEqual({
      lastDay: '2026-11-28',
      count: 1,
    });
  });

  it('keeps yesterday’s streak while today is still available', () => {
    const yesterday = { lastDay: '2026-11-27', count: 4 };
    expect(nextStreak(yesterday, '2026-11-28', false)).toEqual(yesterday);
  });

  it('drops a streak that is already older than yesterday', () => {
    expect(nextStreak({ lastDay: '2026-11-20', count: 6 }, '2026-11-28', false)).toEqual({
      lastDay: '2026-11-20',
      count: 0,
    });
  });

  it('parses corrupt streak storage without throwing', () => {
    const empty = { lastDay: '', count: 0 };
    expect(parseStreak(null)).toEqual(empty);
    expect(parseStreak('nope')).toEqual(empty);
    expect(parseStreak(JSON.stringify({ lastDay: 'bad', count: -2 }))).toEqual(empty);
    expect(parseStreak(JSON.stringify({ lastDay: '2026-11-28', count: 3 }))).toEqual({
      lastDay: '2026-11-28',
      count: 3,
    });
  });

  it('moves across month boundaries', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(nextStreak({ lastDay: '2026-11-30', count: 2 }, '2026-12-01', true)).toEqual({
      lastDay: '2026-12-01',
      count: 3,
    });
  });
});
