import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Save,
  Search,
} from 'lucide-react';
import {
  GlcNoteUpdatePayload,
  PLACEMENT_COURSES,
  StudentRecord,
} from '../types';
import { saveGlcNotes } from '../utils/api';
import { isPlacementOverride, sortStudentsByName } from '../utils/placement';
import { PlacementBadge } from './PlacementBadge';

interface GlcViewProps {
  students: StudentRecord[];
  idToken: string;
  onGlcNotesUpdated: (updated: GlcNoteUpdatePayload[]) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  contextLabel?: string;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function GlcView({
  students,
  idToken,
  onGlcNotesUpdated,
  onDirtyChange,
  contextLabel,
}: GlcViewProps) {
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [feederFilter, setFeederFilter] = useState('ALL');
  const [destFilter, setDestFilter] = useState('ALL');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [overridesOnly, setOverridesOnly] = useState(false);

  const feederSchools = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.site.trim()) set.add(s.site.trim());
    }
    return Array.from(set).sort();
  }, [students]);

  const destinationSchools = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.nextYearSchool.trim()) set.add(s.nextYearSchool.trim());
    }
    return Array.from(set).sort();
  }, [students]);

  const placementOptions = useMemo(() => {
    const set = new Set<string>(PLACEMENT_COURSES);
    for (const s of students) {
      const p = (s.finalPlacement || s.recommendedPlacement).trim();
      if (p) set.add(p);
    }
    return Array.from(set);
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (feederFilter !== 'ALL' && s.site.trim() !== feederFilter) {
          return false;
        }
        if (destFilter !== 'ALL' && s.nextYearSchool.trim() !== destFilter) {
          return false;
        }
        const effectivePlacement = (
          s.finalPlacement || s.recommendedPlacement
        ).trim();
        if (courseFilter !== 'ALL' && effectivePlacement !== courseFilter) {
          return false;
        }
        if (
          overridesOnly &&
          !isPlacementOverride(s.recommendedPlacement, s.finalPlacement)
        ) {
          return false;
        }
        if (q) {
          const hay = `${s.lastName} ${s.firstName} ${s.studentId} ${s.currentTeacher}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice()
      .sort(sortStudentsByName);
  }, [
    students,
    feederFilter,
    destFilter,
    courseFilter,
    overridesOnly,
    searchQuery,
  ]);

  const dirtyRowNumbers = useMemo(() => {
    return Object.keys(noteDrafts)
      .map(Number)
      .filter((rowNum) => {
        const orig = students.find((s) => s.rowNumber === rowNum);
        return orig && noteDrafts[rowNum] !== orig.glcNotes;
      });
  }, [noteDrafts, students]);

  const hasUnsavedChanges = dirtyRowNumbers.length > 0;

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleSaveNotes = async () => {
    if (dirtyRowNumbers.length === 0) return;
    setSaving(true);
    setSaveMessage(null);

    try {
      const updates: GlcNoteUpdatePayload[] = dirtyRowNumbers.map((rowNum) => {
        const s = students.find((st) => st.rowNumber === rowNum)!;
        return {
          rowNumber: rowNum,
          studentId: s.studentId,
          glcNotes: noteDrafts[rowNum],
        };
      });

      const resp = await saveGlcNotes(idToken, updates);
      onGlcNotesUpdated(resp.updatedRows);
      setNoteDrafts((prev) => {
        const copy = { ...prev };
        for (const r of dirtyRowNumbers) {
          delete copy[r];
        }
        return copy;
      });
      setSaveMessage({
        type: 'success',
        text: `Saved ${resp.updatedCount} GLC note${resp.updatedCount === 1 ? '' : 's'} to Google Sheets.`,
      });
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to save GLC notes. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Student ID',
      'Last Name',
      'First Name',
      'Student Email',
      'Feeder School',
      'Destination HS',
      '8th Grade Teacher',
      'Period',
      'Benchmark Score %',
      'Current Math Grade',
      'Recommended Placement',
      'Final Teacher Placement',
      'Override',
      'Teacher Comments',
      'GLC Notes',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const s of filteredStudents) {
      const finalP = s.finalPlacement || s.recommendedPlacement;
      const overridden = isPlacementOverride(
        s.recommendedPlacement,
        s.finalPlacement
      );
      const effectiveNote =
        noteDrafts[s.rowNumber] !== undefined
          ? noteDrafts[s.rowNumber]
          : s.glcNotes;

      lines.push(
        [
          s.studentId,
          s.lastName,
          s.firstName,
          s.studentEmail,
          s.site,
          s.nextYearSchool,
          s.currentTeacher,
          s.period,
          s.benchmarkScore !== null ? `${s.benchmarkScore}%` : '',
          s.currentMathGrade,
          s.recommendedPlacement,
          finalP,
          overridden ? 'YES' : 'NO',
          s.teacherComments,
          effectiveNote,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `wvusd-math8-placement-${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {contextLabel || 'High School GLC Placement Review'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Showing {filteredStudents.length} of {students.length} incoming
            students
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {dirtyRowNumbers.length > 0 && (
            <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
              {dirtyRowNumbers.length} unsaved note
              {dirtyRowNumbers.length === 1 ? '' : 's'}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={saving || dirtyRowNumbers.length === 0}
            onClick={handleSaveNotes}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving
              ? 'Saving...'
              : `Save Notes${dirtyRowNumbers.length > 0 ? ` (${dirtyRowNumbers.length})` : ''}`}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Search Student / Teacher
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name, ID, teacher..."
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Feeder School
          </label>
          <select
            value={feederFilter}
            onChange={(e) => setFeederFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Feeder Schools</option>
            {feederSchools.map((school) => (
              <option key={school} value={school}>
                {school}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Destination School
          </label>
          <select
            value={destFilter}
            onChange={(e) => setDestFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Destination Schools</option>
            {destinationSchools.map((school) => (
              <option key={school} value={school}>
                {school}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Placement Course
          </label>
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Courses</option>
            {placementOptions.map((course) => (
              <option key={course} value={course}>
                {course}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center h-[34px]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-sm text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={overridesOnly}
              onChange={(e) => setOverridesOnly(e.target.checked)}
              className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 w-4 h-4"
            />
            Overrides Only
          </label>
        </div>
      </div>

      {saveMessage && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            saveMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {saveMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{saveMessage.text}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No students match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase tracking-wider bg-slate-50">
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-3">Feeder / Teacher</th>
                  <th className="py-2.5 px-3 text-right">Score %</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                  <th className="py-2.5 px-3">Teacher Recommendation</th>
                  <th className="py-2.5 px-3">Teacher Comments</th>
                  <th className="py-2.5 px-4">GLC Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const finalP = s.finalPlacement || s.recommendedPlacement;
                  const overridden = isPlacementOverride(
                    s.recommendedPlacement,
                    s.finalPlacement
                  );
                  const noteVal =
                    noteDrafts[s.rowNumber] !== undefined
                      ? noteDrafts[s.rowNumber]
                      : s.glcNotes;
                  const isDirty =
                    noteDrafts[s.rowNumber] !== undefined &&
                    noteDrafts[s.rowNumber] !== s.glcNotes;

                  return (
                    <tr
                      key={s.rowNumber}
                      className={`transition-colors ${
                        overridden
                          ? 'bg-rose-50 hover:bg-rose-100/80'
                          : isDirty
                            ? 'bg-amber-50/40 hover:bg-amber-50/70'
                            : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {s.lastName}, {s.firstName}
                        </div>
                        <div className="text-xs text-slate-500">
                          ID: {s.studentId || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-800">
                          {s.site || '—'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {s.currentTeacher || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-800 whitespace-nowrap">
                        {s.benchmarkScore !== null
                          ? `${s.benchmarkScore}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-xs text-slate-800 whitespace-nowrap">
                        {s.currentMathGrade || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <div className="flex items-center gap-1.5">
                            <PlacementBadge
                              placement={finalP}
                              emptyLabel="Unassigned"
                            />
                            {overridden && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                                Override
                              </span>
                            )}
                          </div>
                          {overridden && (
                            <span className="text-[11px] text-rose-700 font-medium">
                              Matrix: {s.recommendedPlacement}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 max-w-[240px]">
                        {s.teacherComments ? (
                          <span className="whitespace-pre-wrap">
                            {s.teacherComments}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 min-w-[220px]">
                        <textarea
                          rows={1}
                          aria-label={`GLC notes for ${s.firstName} ${s.lastName}`}
                          value={noteVal}
                          ref={(el) => {
                            if (el) {
                              el.style.height = 'auto';
                              el.style.height = `${el.scrollHeight}px`;
                            }
                          }}
                          onChange={(e) => {
                            e.target.style.height = 'auto';
                            e.target.style.height = `${e.target.scrollHeight}px`;
                            setSaveMessage(null);
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [s.rowNumber]: e.target.value,
                            }));
                          }}
                          placeholder="Add GLC notes..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none overflow-hidden break-words leading-relaxed"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
