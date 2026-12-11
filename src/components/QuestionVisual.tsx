import { StyleSheet, Text, View } from 'react-native';
import type { Question } from '@/lib/questions';
import { colors, shadow } from '@/theme';

const ROD_CELLS = 10;

/** Tens rods and ones cubes, drawn as the child sees them on the worksheet. */
export function BaseTenBlocks({ tens, ones }: { tens: number; ones: number }) {
  return (
    <View
      accessibilityLabel={`${tens} tens rods and ${ones} ones cubes`}
      style={styles.blocksRow}
    >
      {Array.from({ length: tens }, (_, rod) => (
        <View key={`rod-${rod}`} style={styles.rod}>
          {Array.from({ length: ROD_CELLS }, (_, cell) => (
            <View key={cell} style={styles.rodCell} />
          ))}
        </View>
      ))}
      {ones > 0 ? (
        <View style={styles.cubes}>
          {Array.from({ length: ones }, (_, cube) => (
            <View key={`cube-${cube}`} style={styles.cube} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** T (tens) and O (ones) columns, matching the worksheet's table. */
export function ColumnSum({ columns }: { columns: NonNullable<Question['columns']> }) {
  return (
    <View accessibilityLabel="Tens and ones column sum" style={styles.columnTable}>
      <View style={styles.columnRow}>
        <Text style={[styles.columnCell, styles.columnBlank]} />
        <Text style={[styles.columnCell, styles.columnHead]}>T</Text>
        <Text style={[styles.columnCell, styles.columnHead]}>O</Text>
      </View>
      <View style={styles.columnRow}>
        <Text style={[styles.columnCell, styles.columnBlank]} />
        <Text style={[styles.columnCell, styles.columnDigit]}>{columns.tensTop}</Text>
        <Text style={[styles.columnCell, styles.columnDigit]}>{columns.onesTop}</Text>
      </View>
      <View style={styles.columnRow}>
        <Text style={[styles.columnCell, styles.columnDigit]}>{columns.operator}</Text>
        <Text style={[styles.columnCell, styles.columnDigit]}>{columns.tensBottom}</Text>
        <Text style={[styles.columnCell, styles.columnDigit]}>{columns.onesBottom}</Text>
      </View>
      <View style={styles.columnRow}>
        <Text style={[styles.columnCell, styles.columnBlank]} />
        <Text style={[styles.columnCell, styles.columnAnswer]}>?</Text>
        <Text style={[styles.columnCell, styles.columnAnswer]}>?</Text>
      </View>
    </View>
  );
}

/** Two named worked solutions; the child picks the one that is correct. */
export function SolutionCards({ solutions }: { solutions: NonNullable<Question['solutions']> }) {
  return (
    <View style={styles.solutionsRow}>
      {solutions.map((solution) => (
        <View key={solution.name} style={styles.solutionCard}>
          <Text style={styles.solutionName}>{solution.name}</Text>
          <Text style={styles.solutionWork}>{solution.work}</Text>
          <View style={styles.solutionDivider} />
          <Text style={styles.solutionResult}>{solution.result}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  blocksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
  },
  rod: {
    width: 18,
    borderWidth: 2,
    borderColor: colors.clay,
    borderRadius: 4,
    backgroundColor: colors.claySoft,
    overflow: 'hidden',
  },
  rodCell: {
    height: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.clay,
  },
  cubes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: 52,
    gap: 3,
    marginLeft: 4,
  },
  cube: {
    width: 14,
    height: 14,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 3,
    backgroundColor: colors.primarySoft,
  },
  columnTable: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.line,
  },
  columnRow: {
    flexDirection: 'row',
  },
  columnCell: {
    width: 52,
    paddingVertical: 8,
    textAlign: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  columnBlank: {
    backgroundColor: colors.card,
  },
  columnHead: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.muted,
    backgroundColor: colors.panel,
  },
  columnDigit: {
    fontSize: 30,
    fontWeight: '900',
    color: colors.ink,
    backgroundColor: colors.card,
  },
  columnAnswer: {
    fontSize: 30,
    fontWeight: '900',
    color: colors.muted,
    backgroundColor: colors.primarySoft,
  },
  solutionsRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 10,
  },
  solutionCard: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    ...shadow,
  },
  solutionName: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.clay,
  },
  solutionWork: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 8,
  },
  solutionDivider: {
    alignSelf: 'stretch',
    height: 2,
    backgroundColor: colors.line,
    marginVertical: 8,
  },
  solutionResult: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.primary,
  },
});
