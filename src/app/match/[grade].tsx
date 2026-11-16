import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { LockedView } from '@/components/LockedView';
import { MatchingGame, type MatchingBoardItem } from '@/components/MatchingGame';
import { ACTIVITIES } from '@/data/activities';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import { buildMatch } from '@/lib/questions';
import type { Grade } from '@/theme';

const meta = ACTIVITIES.match;

function toItems(grade: Grade): MatchingBoardItem[] {
  return buildMatch(grade).map((pair) => ({
    id: pair.id,
    left: pair.left,
    right: pair.right,
    leftLabel: `Sum ${pair.left}`,
    rightLabel: `Answer ${pair.right}`,
  }));
}

export default function MatchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing the second free game keeps the results.
  const [allowed] = useState(() => isUnlocked(grade, 'match'));
  const [round, setRound] = useState(0);
  const [items, setItems] = useState<MatchingBoardItem[]>(() => toItems(grade));

  const restart = () => {
    setItems(toItems(grade));
    setRound((value) => value + 1);
  };

  if (!allowed) {
    return <LockedView grade={grade} activity="match" />;
  }

  return (
    <MatchingGame
      key={round}
      title={meta.title}
      subtitle={`Class ${grade} · Tap a sum, then its answer`}
      accent={meta.color}
      soft={meta.soft}
      instruction="Find the answer for each sum. Tap one box on the left, then one on the right."
      leftTitle="Sum"
      rightTitle="Answer"
      items={items}
      resultEmoji="🧩"
      onRecord={(stars, percent) => {
        record(grade, 'match', stars, percent);
        markTrialPlayed(grade, 'match');
      }}
      onRestart={restart}
      onBack={() => router.replace(`/class/${grade}`)}
    />
  );
}
