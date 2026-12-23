/** Letter-grade colours, shared by every screen that shows a grade. */
const GRADE_COLORS: Record<string, string> = {
  AAA: '#ffd23d',
  AA: '#38f0ff',
  A: '#59f07f',
  B: '#5db4ff',
  C: '#ff9d3d',
  D: '#ff5d47',
  F: '#ff4040', // judge.grade returns 'F' for a failed run
};
export const gradeColor = (grade: string): string => GRADE_COLORS[grade] ?? 'var(--color-ink)';
