import { isActivityId, type ActivityId } from '@/data/activities';
import type { Grade } from '@/theme';

export function parseGrade(value: string | string[] | undefined): Grade {
  const raw = Array.isArray(value) ? value[0] : value;
  const grade = Number(raw);
  return grade >= 1 && grade <= 5 ? (grade as Grade) : 1;
}

export function parseActivity(value: string | string[] | undefined): ActivityId {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && isActivityId(raw) ? raw : 'addition';
}
