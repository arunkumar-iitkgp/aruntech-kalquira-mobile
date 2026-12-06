import {
  FREE_NURSERY_TARGETS,
  NURSERY_LOWERCASE,
  NURSERY_NUMBERS,
  NURSERY_UPPERCASE,
  findNearestTarget,
  getNurseryTargets,
  getPlayableNurseryTargets,
  isFreeNurseryTarget,
  isNurseryMatch,
} from '@/lib/nurseryMatch';

describe('nurseryMatch', () => {
  it('provides 20 numbers', () => {
    expect(NURSERY_NUMBERS).toHaveLength(20);
    expect(NURSERY_NUMBERS[0]).toBe('1');
    expect(NURSERY_NUMBERS[19]).toBe('20');
  });

  it('provides 26 uppercase and 26 lowercase letters', () => {
    expect(NURSERY_UPPERCASE).toHaveLength(26);
    expect(NURSERY_LOWERCASE).toHaveLength(26);
    expect(NURSERY_UPPERCASE[0]).toBe('A');
    expect(NURSERY_UPPERCASE[25]).toBe('Z');
    expect(NURSERY_LOWERCASE[0]).toBe('a');
    expect(NURSERY_LOWERCASE[25]).toBe('z');
  });

  it('returns ordered targets per mode', () => {
    expect(getNurseryTargets('numbers')).toEqual(NURSERY_NUMBERS);
    expect(getNurseryTargets('uppercase')).toEqual(NURSERY_UPPERCASE);
    expect(getNurseryTargets('lowercase')).toEqual(NURSERY_LOWERCASE);
  });

  it('matches identical tiles and targets', () => {
    expect(isNurseryMatch('2', '2')).toBe(true);
    expect(isNurseryMatch('a', 'A')).toBe(false);
  });

  it('frees only 1–3, A–C and a–c', () => {
    expect([...FREE_NURSERY_TARGETS].sort()).toEqual(
      ['1', '2', '3', 'A', 'B', 'C', 'a', 'b', 'c'].sort(),
    );
    for (const value of ['1', '2', '3', 'A', 'B', 'C', 'a', 'b', 'c']) {
      expect(isFreeNurseryTarget(value)).toBe(true);
    }
    for (const value of ['4', '10', '20', 'D', 'Z', 'd', 'z']) {
      expect(isFreeNurseryTarget(value)).toBe(false);
    }
  });

  it('keeps the paid targets off the board until Nursery is unlocked', () => {
    expect(getPlayableNurseryTargets('numbers', false)).toEqual(['1', '2', '3']);
    expect(getPlayableNurseryTargets('uppercase', false)).toEqual(['A', 'B', 'C']);
    expect(getPlayableNurseryTargets('lowercase', false)).toEqual(['a', 'b', 'c']);
    expect(getPlayableNurseryTargets('numbers', true)).toHaveLength(20);
    expect(getPlayableNurseryTargets('uppercase', true)).toHaveLength(26);
    expect(getPlayableNurseryTargets('lowercase', true)).toHaveLength(26);
  });

  it('finds nearest target within threshold', () => {
    const layouts = [
      { value: '1', x: 0, y: 0, width: 40, height: 40 },
      { value: '2', x: 100, y: 0, width: 40, height: 40 },
    ];
    expect(findNearestTarget({ x: 20, y: 20 }, layouts, 30)).toBe('1');
    expect(findNearestTarget({ x: 120, y: 20 }, layouts, 30)).toBe('2');
    expect(findNearestTarget({ x: 500, y: 500 }, layouts, 30)).toBeNull();
  });
});