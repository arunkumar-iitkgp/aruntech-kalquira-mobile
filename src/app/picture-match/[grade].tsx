import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { LockedView } from '@/components/LockedView';
import { MatchingGame, type MatchingBoardItem } from '@/components/MatchingGame';
import { ACTIVITIES } from '@/data/activities';
import { buildPictureMatch } from '@/data/pictures';
import { useEntitlement } from '@/lib/entitlement';
import { parseGrade } from '@/lib/params';
import { useActivityTimer, useProgress } from '@/lib/progress';
import type { Grade } from '@/theme';

const meta = ACTIVITIES.pictures;

function toItems(grade: Grade): MatchingBoardItem[] {
  return buildPictureMatch(grade).map((card) => ({
    id: card.id,
    left: card.emoji,
    right: card.letter,
    leftLabel: `Picture ${card.word}`,
    rightLabel: `Letter ${card.letter}`,
  }));
}

export default function PictureMatchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ grade?: string }>();
  const grade = parseGrade(params.grade);
  useActivityTimer(grade);
  const { record } = useProgress();
  const { isUnlocked, markTrialPlayed } = useEntitlement();
  // Decided once on open, so finishing the second free game keeps the results.
  const [allowed] = useState(() => isUnlocked(grade, 'pictures'));
  const [round, setRound] = useState(0);
  const [items, setItems] = useState<MatchingBoardItem[]>(() => toItems(grade));

  const restart = () => {
    setItems(toItems(grade));
    setRound((value) => value + 1);
  };

  if (!allowed) {
    return <LockedView grade={grade} activity="pictures" />;
  }

  return (
    <MatchingGame
      key={round}
      title={meta.title}
      subtitle={`Class ${grade} · Tap a picture, then its first letter`}
      accent={meta.color}
      soft={meta.soft}
      instruction="Say the picture's name, then tap the letter it starts with."
      leftTitle="Picture"
      rightTitle="First letter"
      items={items}
      resultEmoji="🖼️"
      resultTitle="All matched!"
      leftVariant="picture"
      rightVariant="letter"
      onRecord={(stars, percent) => {
        record(grade, 'pictures', stars, percent);
        markTrialPlayed(grade, 'pictures');
      }}
      onRestart={restart}
      onBack={() => router.replace(`/class/${grade}`)}
    />
  );
}
