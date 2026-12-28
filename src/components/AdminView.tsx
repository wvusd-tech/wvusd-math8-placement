import { useMemo, useState } from 'react';
import { GraduationCap, Users } from 'lucide-react';
import {
  DirectoryData,
  GlcNoteUpdatePayload,
  StudentRecord,
  TeacherUpdatePayload,
} from '../types';
import { normalizeText } from '../utils/placement';
import { GlcView } from './GlcView';
import { TeacherView } from './TeacherView';

interface AdminViewProps {
  students: StudentRecord[];
  directory: DirectoryData | null;
  idToken: string;
  onStudentsUpdated: (
    updated: Array<TeacherUpdatePayload & { recommendedPlacement: string }>
  ) => void;
  onGlcNotesUpdated: (updated: GlcNoteUpdatePayload[]) => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

type AdminMode = 'TEACHER' | 'GLC';

export function AdminView({
  students,
  directory,
  idToken,
  onStudentsUpdated,
  onGlcNotesUpdated,
  onDirtyChange,
}: AdminViewProps) {
  const [mode, setMode] = useState<AdminMode>('TEACHER');

  // Middle School Sites & Teachers
  const teacherList = useMemo(() => {
    if (directory?.teachers && directory.teachers.length > 0) {
      return directory.teachers;
    }
    const seen = new Set<string>();
    const list: Array<{ site: string; teacherName: string; teacherEmail: string }> = [];
    for (const s of students) {
      if (!s.site || !s.currentTeacher) continue;
      const key = `${s.site}::${s.currentTeacher}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({
          site: s.site,
          teacherName: s.currentTeacher,
          teacherEmail: '',
        });
      }
    }
    return list;
  }, [directory, students]);

  const middleSchoolSites = useMemo(() => {
    const set = new Set<string>();
    for (const t of teacherList) {
      if (t.site) set.add(t.site);
    }
    return Array.from(set).sort();
  }, [teacherList]);

  const [selectedMsSite, setSelectedMsSite] = useState<string>('ALL');
  const [selectedTeacher, setSelectedTeacher] = useState<string>('ALL');

  const filteredTeachersForSite = useMemo(() => {
    return teacherList.filter(
      (t) => selectedMsSite === 'ALL' || t.site === selectedMsSite
    );
  }, [teacherList, selectedMsSite]);

  // High School GLC Sites
  const highSchoolSites = useMemo(() => {
    const set = new Set<string>(directory?.glcSites || []);
    for (const s of students) {
      if (s.nextYearSchool.trim()) set.add(s.nextYearSchool.trim());
    }
    return Array.from(set).sort();
  }, [directory, students]);

  const [selectedHsSite, setSelectedHsSite] = useState<string>('ALL');

  const teacherViewStudents = useMemo(() => {
    const selectedTeacherObj =
      selectedTeacher !== 'ALL'
        ? teacherList.find((t) => t.teacherName === selectedTeacher)
        : undefined;

    return students.filter((s) => {
      if (
        selectedMsSite !== 'ALL' &&
        normalizeText(s.site) !== normalizeText(selectedMsSite)
      ) {
        return false;
      }
      if (selectedTeacher !== 'ALL') {
        const tNorm = normalizeText(selectedTeacher);
        const matchesName = normalizeText(s.currentTeacher) === tNorm;
        const matchesEmail = Boolean(
          selectedTeacherObj?.teacherEmail &&
            s.teacherEmail &&
            normalizeText(s.teacherEmail) ===
              normalizeText(selectedTeacherObj.teacherEmail)
        );
        if (!matchesName && !matchesEmail) {
          return false;
        }
      }
      return true;
    });
  }, [students, teacherList, selectedMsSite, selectedTeacher]);

  const glcViewStudents = useMemo(() => {
    if (selectedHsSite === 'ALL') return students;
    const target = normalizeText(selectedHsSite);
    return students.filter((s) => {
      const dest = normalizeText(s.nextYearSchool);
      return dest === target || dest.includes(target) || target.includes(dest);
    });
  }, [students, selectedHsSite]);

  return (
    <div className="space-y-5">
      {/* Admin View Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 mr-1">
            Admin View Mode:
          </span>
          <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('TEACHER')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                mode === 'TEACHER'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Middle School Teacher
            </button>
            <button
              type="button"
              onClick={() => setMode('GLC')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                mode === 'GLC'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              High School GLC
            </button>
          </div>
        </div>

        {mode === 'TEACHER' ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">
                Middle School:
              </label>
              <select
                value={selectedMsSite}
                onChange={(e) => {
                  setSelectedMsSite(e.target.value);
                  setSelectedTeacher('ALL');
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="ALL">All Middle Schools</option>
                {middleSchoolSites.map((site) => (
                  <option key={site} value={site}>
                    {site}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-600">
                Teacher:
              </label>
              <select
                value={selectedTeacher}
                onChange={(e) => setSelectedTeacher(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="ALL">All Teachers</option>
                {filteredTeachersForSite.map((t) => (
                  <option
                    key={`${t.site}-${t.teacherName}`}
                    value={t.teacherName}
                  >
                    {t.teacherName} ({t.site})
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">
              High School GLC Site:
            </label>
            <select
              value={selectedHsSite}
              onChange={(e) => setSelectedHsSite(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All High Schools</option>
              {highSchoolSites.map((site) => (
                <option key={site} value={site}>
                  {site}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {mode === 'TEACHER' ? (
        <TeacherView
          students={teacherViewStudents}
          idToken={idToken}
          onStudentsUpdated={onStudentsUpdated}
          onDirtyChange={onDirtyChange}
          contextLabel={
            selectedTeacher !== 'ALL'
              ? `Teacher View: ${selectedTeacher}`
              : selectedMsSite !== 'ALL'
                ? `Teacher View: ${selectedMsSite} (All Teachers)`
                : 'Teacher View: All Middle Schools'
          }
        />
      ) : (
        <GlcView
          students={glcViewStudents}
          idToken={idToken}
          onGlcNotesUpdated={onGlcNotesUpdated}
          onDirtyChange={onDirtyChange}
          contextLabel={
            selectedHsSite !== 'ALL'
              ? `GLC View: ${selectedHsSite}`
              : 'GLC View: All High Schools'
          }
        />
      )}
    </div>
  );
}
