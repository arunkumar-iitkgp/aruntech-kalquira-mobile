import {
  NURSERY_LOWERCASE,
  NURSERY_NUMBERS,
  NURSERY_UPPERCASE,
  findNearestTarget,
  getNurseryTargets,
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