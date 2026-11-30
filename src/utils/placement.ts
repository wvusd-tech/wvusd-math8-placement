import { PlacementCourse, StudentRecord } from '../types';

/**
 * Normalizes a grade string to A, B, C, D, F, or ''.
 */
export function normalizeGrade(grade: string): string {
  const g = String(grade || '').trim().toUpperCase();
  if (!g) return '';
  const letter = g.charAt(0);
  return ['A', 'B', 'C', 'D', 'F'].includes(letter) ? letter : '';
}

/**
 * Placement Calculation Logic:
 * - Score % >= 55: Grade A/B/C -> "Algebra 1", else -> "Double Period Algebra 1"
 * - Score % >= 40: Grade A/B -> "Algebra 1", Grade C -> "Double Period Algebra 1", else -> "Intro to Algebra"
 * - Score % >= 0:  Grade A/B/C -> "Double Period Algebra 1", Grade D/F -> "Intro to Algebra"
 */
export function calculateRecommendedPlacement(
  scorePercent: number | null,
  grade: string
): PlacementCourse | '' {
  if (scorePercent === null || Number.isNaN(scorePercent)) {
    return '';
  }
  const g = normalizeGrade(grade);
  if (!g) {
    return '';
  }

  if (scorePercent >= 55) {
    return g === 'A' || g === 'B' || g === 'C'
      ? 'Algebra 1'
      : 'Double Period Algebra 1';
  }
  if (scorePercent >= 40) {
    if (g === 'A' || g === 'B') return 'Algebra 1';
    if (g === 'C') return 'Double Period Algebra 1';
    return 'Intro to Algebra';
  }
  if (scorePercent >= 0) {
    return g === 'A' || g === 'B' || g === 'C'
      ? 'Double Period Algebra 1'
      : 'Intro to Algebra';
  }
  return '';
}

export function isPlacementOverride(
  recommended: string,
  finalPlacement: string
): boolean {
  const rec = recommended.trim();
  const fin = finalPlacement.trim();
  return Boolean(rec && fin && rec !== fin);
}

export function getPlacementBadgeClasses(placement: string): string {
  switch (placement) {
    case 'Algebra 1':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Double Period Algebra 1':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Intro to Algebra':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function sortStudentsByName(a: StudentRecord, b: StudentRecord): number {
  const lastCmp = a.lastName.localeCompare(b.lastName, undefined, {
    sensitivity: 'base',
  });
  if (lastCmp !== 0) return lastCmp;
  return a.firstName.localeCompare(b.firstName, undefined, {
    sensitivity: 'base',
  });
}

export function comparePeriods(a: string, b: string): number {
  const numA = parseInt(a, 10);
  const numB = parseInt(b, 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
    return numA - numB;
  }
  if (!Number.isNaN(numA)) return -1;
  if (!Number.isNaN(numB)) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function normalizeText(val: string): string {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
