import { ACTIVITIES, CLASS_ACTIVITIES, type ActivityId } from '@/data/activities';
import { dayKey, type ChildProgress } from '@/lib/progress';
import type { Grade } from '@/theme';

export const CLASS_GRADES: Grade[] = [1, 2, 3, 4, 5];

export type ActivityStat = {
  grade: Grade;
  activity: ActivityId;
  title: string;
  plays: number;
  bestPercent: number;
  stars: number;
  updatedAt: number;
};

export type ClassStat = {
  grade: Grade;
  activities: number;
  played: number;
  /** Share of the class's games with a finished attempt, 0–1. */
  completion: number;
  starsToday: number;
  possibleStarsToday: number;
  accuracy: number | null;
  playMs: number;
};

export type ChildSummary = {
  gamesPlayed: number;
  activitiesPlayed: number;
  totalActivities: number;
  /** Average best score across the games played, or null when none. */
  accuracy: number | null;
  stars: number;
  starsToday: number;
  playMs: number;
  nurseryMs: number;
  strong: ActivityStat[];
  weak: ActivityStat[];
  classes: ClassStat[];
};

/**
 * Turns one child's stored record into the numbers the Progress tab and the
 * Parent dashboard show. Kept pure so both screens agree on every figure.
 */
export function summarizeChild(record: ChildProgress): ChildSummary {
  const today = dayKey();
  const stats: ActivityStat[] = [];
  const classes: ClassStat[] = [];
  let gamesPlayed = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let starsToday = 0;

  for (const grade of CLASS_GRADES) {
    const gradeProgress = record.activities[String(grade)] ?? {};
    const activityIds = CLASS_ACTIVITIES[grade];
    let classStars = 0;
    let classScoreSum = 0;
    let classScoreCount = 0;
    let classPlayed = 0;

    for (const activity of activityIds) {
      const saved = gradeProgress[activity];
      if (!saved) continue;

      classPlayed += 1;
      gamesPlayed += saved.plays;
      scoreSum += saved.bestPercent;
      scoreCount += 1;
      classScoreSum += saved.bestPercent;
      classScoreCount += 1;

      const todayStars = saved.day === today ? saved.stars : 0;
      classStars += todayStars;
      starsToday += todayStars;

      stats.push({
        grade,
        activity,
        title: ACTIVITIES[activity].title,
        plays: saved.plays,
        bestPercent: saved.bestPercent,
        stars: todayStars,
        updatedAt: saved.updatedAt ?? 0,
      });
    }

    classes.push({
      grade,
      activities: activityIds.length,
      played: classPlayed,
      completion: activityIds.length > 0 ? classPlayed / activityIds.length : 0,
      starsToday: classStars,
      possibleStarsToday: activityIds.length * 3,
      accuracy: classScoreCount > 0 ? Math.round(classScoreSum / classScoreCount) : null,
      playMs: record.playMsByGrade[String(grade)] ?? 0,
    });
  }

  return {
    gamesPlayed,
    activitiesPlayed: stats.length,
    totalActivities: CLASS_GRADES.reduce((sum, grade) => sum + CLASS_ACTIVITIES[grade].length, 0),
    accuracy: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : null,
    stars: record.totalStars,
    starsToday,
    playMs: record.playMs,
    nurseryMs: record.playMsByGrade.nursery ?? 0,
    strong: stats.filter((entry) => entry.bestPercent >= 80),
    weak: stats.filter((entry) => entry.bestPercent < 50),
    classes,
  };
}

/** Minutes as a short, parent-readable string: "0 min", "12 min", "1h 5m". */
export function formatDuration(ms: number) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return '0 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
