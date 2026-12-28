export type UserRole = 'TEACHER' | 'GLC' | 'ADMIN';

export type PlacementCourse =
  | 'Algebra 1'
  | 'Double Period Algebra 1'
  | 'Intro to Algebra';

export const PLACEMENT_COURSES: PlacementCourse[] = [
  'Algebra 1',
  'Double Period Algebra 1',
  'Intro to Algebra',
];

export const MATH_GRADES = ['A', 'B', 'C', 'D', 'F'] as const;
export type MathGrade = (typeof MATH_GRADES)[number] | '';

export interface TeacherMatch {
  site: string;
  teacherName: string;
  teacherEmail: string;
}

export interface UserProfile {
  email: string;
  displayName: string;
  role: UserRole;
  glcSites: string[];
  teacherMatches: TeacherMatch[];
}

export interface DirectoryData {
  teachers: TeacherMatch[];
  glcSites: string[];
}

export interface StudentRecord {
  rowNumber: number;
  timestamp: string;
  studentEmail: string;
  site: string;
  schoolYear: string;
  currentTeacher: string;
  teacherEmail?: string;
  period: string;
  studentId: string;
  rawScore: string;
  firstName: string;
  lastName: string;
  benchmarkScore: number | null;
  currentMathGrade: string;
  nextYearSchool: string;
  recommendedPlacement: string;
  finalPlacement: string;
  teacherComments: string;
  glcNotes: string;
}

export interface PortalDataResponse {
  ok: true;
  user: UserProfile;
  directory: DirectoryData | null;
  students: StudentRecord[];
}

export interface TeacherUpdatePayload {
  rowNumber: number;
  studentId: string;
  currentMathGrade: string;
  finalPlacement: string;
  teacherComments: string;
}

export interface GlcNoteUpdatePayload {
  rowNumber: number;
  studentId: string;
  glcNotes: string;
}

export interface SaveResponse<T> {
  ok: true;
  updatedCount: number;
  updatedRows: T[];
}
