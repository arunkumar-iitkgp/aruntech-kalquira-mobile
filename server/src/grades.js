/** Class-number helpers shared by the admin and content routes. */
export const CLASS_GRADES = [1, 2, 3, 4, 5];

export function parseGrade(value) {
  const grade = Number(value);
  if (!Number.isInteger(grade) || grade < 1 || grade > 5) {
    throw new Error('Choose a class between 1 and 5.');
  }
  return grade;
}

/** Admin class targets: Nursery alongside Classes 1-5. */
export function parseAdminClass(value) {
  if (String(value ?? '').trim().toLowerCase() === 'nursery') return 'nursery';
  return parseGrade(value);
}
