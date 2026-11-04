export const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

export const pickOne = <T,>(items: readonly T[]): T => items[rand(0, items.length - 1)];

export function shuffleList<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rand(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
