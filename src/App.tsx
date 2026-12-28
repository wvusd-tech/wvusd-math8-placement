import { useCallback, useMemo, useState } from 'react';
import { Calendar, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { AdminView } from './components/AdminView';
import { GlcView } from './components/GlcView';
import { GoogleSignInGate } from './components/GoogleSignInGate';
import { TeacherView } from './components/TeacherView';
import {
  DirectoryData,
  GlcNoteUpdatePayload,
  StudentRecord,
  TeacherUpdatePayload,
  UserProfile,
} from './types';
import { fetchPortalData } from './utils/api';

export default function App() {
  const [idToken, setIdToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [directory, setDirectory] = useState<DirectoryData | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('ALL');

  const schoolYears = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const y = s.schoolYear.trim();
      if (y) set.add(y);
    }
    return Array.from(set).sort((a, b) =>
      b.localeCompare(a, undefined, { numeric: true })
    );
  }, [students]);

  const yearFilteredStudents = useMemo(() => {
    if (selectedYear === 'ALL') return students;
    return students.filter((s) => s.schoolYear.trim() === selectedYear);
  }, [students, selectedYear]);

  const loadData = useCallback(async (token: string) => {
    setLoading(true);
    setAuthError(null);
    try {
      const data = await fetchPortalData(token);
      setIdToken(token);
      setUser(data.user);
      setDirectory(data.directory);
      setStudents(data.students);

      const years = Array.from(
        new Set(
          data.students
            .map((s) => s.schoolYear.trim())
            .filter(Boolean)
        )
      ).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      setSelectedYear((prev) =>
        prev !== 'ALL' && years.includes(prev) ? prev : years[0] || 'ALL'
      );
    } catch (err) {
      setIdToken(null);
      setUser(null);
      setStudents([]);
      setAuthError(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSignOut = () => {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Discard them and sign out?')
    ) {
      return;
    }
    window.google?.accounts?.id?.disableAutoSelect();
    setIdToken(null);
    setUser(null);
    setDirectory(null);
    setStudents([]);
    setAuthError(null);
    setHasUnsavedChanges(false);
  };

  const handleRefresh = () => {
    if (!idToken) return;
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved changes. Discard them and refresh?')
    ) {
      return;
    }
    loadData(idToken);
  };

  const handleTeacherUpdates = useCallback(
    (
      updated: Array<TeacherUpdatePayload & { recommendedPlacement: string }>
    ) => {
      const byRow = new Map(updated.map((u) => [u.rowNumber, u]));
      setStudents((prev) =>
        prev.map((s) => {
          const u = byRow.get(s.rowNumber);
          if (!u) return s;
          return {
            ...s,
            currentMathGrade: u.currentMathGrade,
            recommendedPlacement: u.recommendedPlacement,
            finalPlacement: u.finalPlacement,
            teacherComments: u.teacherComments,
          };
        })
      );
    },
    []
  );

  const handleGlcNotesUpdates = useCallback(
    (updated: GlcNoteUpdatePayload[]) => {
      const byRow = new Map(updated.map((u) => [u.rowNumber, u]));
      setStudents((prev) =>
        prev.map((s) => {
          const u = byRow.get(s.rowNumber);
          if (!u) return s;
          return {
            ...s,
            glcNotes: u.glcNotes,
          };
        })
      );
    },
    []
  );

  if (loading && !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-sm font-medium text-slate-600">
          Verifying credentials &amp; loading placement data...
        </p>
      </div>
    );
  }

  if (!idToken || !user) {
    return <GoogleSignInGate onCredential={loadData} authError={authError} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt="WVUSD Math 8 Placement Portal logo"
              className="w-9 h-9 object-contain"
            />
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">
                WVUSD Math 8 Placement Portal
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{user.email}</span>
                <span>&bull;</span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-100">
                  {user.role}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {schoolYears.length > 0 && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <select
                  aria-label="School Year"
                  value={selectedYear}
                  onChange={(e) => {
                    if (
                      hasUnsavedChanges &&
                      !window.confirm(
                        'You have unsaved changes. Discard them and switch school year?'
                      )
                    ) {
                      return;
                    }
                    setSelectedYear(e.target.value);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
                >
                  {schoolYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                  <option value="ALL">All Years</option>
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {user.role === 'TEACHER' && (
          <TeacherView
            students={yearFilteredStudents}
            idToken={idToken}
            onStudentsUpdated={handleTeacherUpdates}
            onDirtyChange={setHasUnsavedChanges}
            contextLabel={
              user.teacherMatches.length > 0
                ? `${user.teacherMatches[0].teacherName} — ${user.teacherMatches[0].site}`
                : 'Teacher Placement Roster'
            }
          />
        )}

        {user.role === 'GLC' && (
          <GlcView
            students={yearFilteredStudents}
            idToken={idToken}
            onGlcNotesUpdated={handleGlcNotesUpdates}
            onDirtyChange={setHasUnsavedChanges}
            contextLabel={
              user.glcSites.length > 0
                ? `GLC Placement Review — ${user.glcSites.join(', ')}`
                : 'GLC Placement Review'
            }
          />
        )}

        {user.role === 'ADMIN' && (
          <AdminView
            students={yearFilteredStudents}
            directory={directory}
            idToken={idToken}
            onStudentsUpdated={handleTeacherUpdates}
            onGlcNotesUpdated={handleGlcNotesUpdates}
            onDirtyChange={setHasUnsavedChanges}
          />
        )}
      </main>
    </div>
  );
}
