import { Screen, TopBar } from '@/components/ui';
import { colors } from '@/theme';
import NurseryDragMatch from '@/components/NurseryDragMatch';

export default function NurseryMatchScreen() {
  return (
    <Screen>
      <TopBar title="Nursery" subtitle="Trace & write or drag & match" accent={colors.primary} />
      <NurseryDragMatch />
    </Screen>
  );
}