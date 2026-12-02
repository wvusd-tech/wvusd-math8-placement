import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Save,
} from 'lucide-react';
import {
  MATH_GRADES,
  PLACEMENT_COURSES,
  StudentRecord,
  TeacherUpdatePayload,
} from '../types';
import { saveTeacherUpdates } from '../utils/api';
import {
  calculateRecommendedPlacement,
  comparePeriods,
  isPlacementOverride,
  sortStudentsByName,
} from '../utils/placement';
import { PlacementBadge } from './PlacementBadge';

interface TeacherDraft {
  currentMathGrade: string;
  finalPlacement: string;
  teacherComments: string;
}

const PERIOD_THEMES = [
  { header: 'bg-slate-100', border: 'border-l-4 border-l-slate-400' },
  { header: 'bg-blue-50', border: 'border-l-4 border-l-blue-400' },
  { header: 'bg-teal-50', border: 'border-l-4 border-l-teal-400' },
  { header: 'bg-indigo-50', border: 'border-l-4 border-l-indigo-400' },
  { header: 'bg-violet-50', border: 'border-l-4 border-l-violet-400' },
  { header: 'bg-cyan-50', border: 'border-l-4 border-l-cyan-400' },
];

function getPeriodTheme(period: string, fallbackIndex: number) {
  const num = parseInt(period, 10);
  const idx = !Number.isNaN(num) && num > 0 ? num - 1 : fallbackIndex;
  return PERIOD_THEMES[idx % PERIOD_THEMES.length];
}

interface TeacherViewProps {
  students: StudentRecord[];
  idToken: string;
  onStudentsUpdated: (
    updated: Array<TeacherUpdatePayload & { recommendedPlacement: string }>
  ) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  contextLabel?: string;
}

export function TeacherView({
  students,
  idToken,
  onStudentsUpdated,
  onDirtyChange,
  contextLabel,
}: TeacherViewProps) {
  const [drafts, setDrafts] = useState<Record<number, TeacherDraft>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showRubric, setShowRubric] = useState(false);

  const getEffectiveValues = (s: StudentRecord) => {
    const draft = drafts[s.rowNumber];
    const currentMathGrade = draft ? draft.currentMathGrade : s.currentMathGrade;
    const recommendedPlacement = calculateRecommendedPlacement(
      s.benchmarkScore,
      currentMathGrade
    );
    const finalPlacement = draft
      ? draft.finalPlacement
      : s.finalPlacement || recommendedPlacement;
    const teacherComments = draft ? draft.teacherComments : s.teacherComments;

    return {
      currentMathGrade,
      recommendedPlacement,
      finalPlacement,
      teacherComments,
      isDirty: Boolean(draft),
    };
  };

  const dirtyRowNumbers = useMemo(() => {
    return Object.keys(drafts)
      .map(Number)
      .filter((rowNum) => {
        const orig = students.find((s) => s.rowNumber === rowNum);
        if (!orig) return false;
        const d = drafts[rowNum];
        const origRec = calculateRecommendedPlacement(
          orig.benchmarkScore,
          orig.currentMathGrade
        );
        const origFinal = orig.finalPlacement || origRec;
        return (
          d.currentMathGrade !== orig.currentMathGrade ||
          d.finalPlacement !== origFinal ||
          d.teacherComments !== orig.teacherComments
        );
      });
  }, [drafts, students]);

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

  const groupedByPeriod = useMemo(() => {
    const map = new Map<string, StudentRecord[]>();
    for (const student of students) {
      const periodKey = student.period.trim() || 'Unassigned';
      const list = map.get(periodKey) || [];
      list.push(student);
      map.set(periodKey, list);
    }

    const sortedPeriods = Array.from(map.keys()).sort(comparePeriods);
    return sortedPeriods.map((period) => ({
      period,
      students: (map.get(period) || []).slice().sort(sortStudentsByName),
    }));
  }, [students]);

  const updateDraft = (
    student: StudentRecord,
    patch: Partial<TeacherDraft>
  ) => {
    setSaveMessage(null);
    setDrafts((prev) => {
      const current = prev[student.rowNumber] || {
        currentMathGrade: student.currentMathGrade,
        finalPlacement:
          student.finalPlacement ||
          calculateRecommendedPlacement(
            student.benchmarkScore,
            student.currentMathGrade
          ),
        teacherComments: student.teacherComments,
      };

      const next: TeacherDraft = { ...current, ...patch };

      // If grade changed and finalPlacement wasn't manually overridden from previous recommendation,
      // sync finalPlacement to the new live recommendation automatically.
      if (patch.currentMathGrade !== undefined) {
        const oldRec = calculateRecommendedPlacement(
          student.benchmarkScore,
          current.currentMathGrade
        );
        const newRec = calculateRecommendedPlacement(
          student.benchmarkScore,
          patch.currentMathGrade
        );
        if (!current.finalPlacement || current.finalPlacement === oldRec) {
          next.finalPlacement = newRec;
        }
      }

      return { ...prev, [student.rowNumber]: next };
    });
  };

  const handleSaveAll = async () => {
    if (dirtyRowNumbers.length === 0) return;
    setSaving(true);
    setSaveMessage(null);

    try {
      const updates: TeacherUpdatePayload[] = dirtyRowNumbers.map((rowNum) => {
        const s = students.find((st) => st.rowNumber === rowNum)!;
        const d = drafts[rowNum];
        return {
          rowNumber: rowNum,
          studentId: s.studentId,
          currentMathGrade: d.currentMathGrade,
          finalPlacement: d.finalPlacement,
          teacherComments: d.teacherComments,
        };
      });

      const resp = await saveTeacherUpdates(idToken, updates);
      onStudentsUpdated(resp.updatedRows);
      setDrafts((prev) => {
        const copy = { ...prev };
        for (const r of dirtyRowNumbers) {
          delete copy[r];
        }
        return copy;
      });
      setSaveMessage({
        type: 'success',
        text: `Saved ${resp.updatedCount} student update${resp.updatedCount === 1 ? '' : 's'} to Google Sheets.`,
      });
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to save updates. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const stats = useMemo(() => {
    let graded = 0;
    let overrides = 0;
    for (const s of students) {
      const eff = getEffectiveValues(s);
      if (eff.currentMathGrade) graded += 1;
      if (isPlacementOverride(eff.recommendedPlacement, eff.finalPlacement)) {
        overrides += 1;
      }
    }
    return { total: students.length, graded, overrides };
  }, [students, drafts]);

  return (
    <div className="space-y-5">
      {/* Action & Summary Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              {contextLabel || 'Teacher Placement Roster'}
            </h2>
            <button
              type="button"
              onClick={() => setShowRubric((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium px-2 py-0.5 rounded bg-blue-50 border border-blue-100"
            >
              <Info className="w-3.5 h-3.5" />
              Placement Rules
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {stats.total} students &bull; {stats.graded} graded &bull;{' '}
            {stats.overrides} override{stats.overrides === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {dirtyRowNumbers.length > 0 && (
            <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
              {dirtyRowNumbers.length} unsaved change
              {dirtyRowNumbers.length === 1 ? '' : 's'}
            </span>
          )}
          <button
            type="button"
            disabled={saving || dirtyRowNumbers.length === 0}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving
              ? 'Saving...'
              : `Save Changes${dirtyRowNumbers.length > 0 ? ` (${dirtyRowNumbers.length})` : ''}`}
          </button>
        </div>
      </div>

      {showRubric && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs text-slate-700 space-y-1.5">
          <div className="font-semibold text-slate-900">
            Auto-Calculated Placement Matrix
          </div>
          <ul className="list-disc list-inside space-y-0.5">
            <li>
              <span className="font-medium">Benchmark &ge; 55%:</span> Grade
              A/B/C &rarr; <span className="font-medium">Algebra 1</span>; Grade
              D/F &rarr;{' '}
              <span className="font-medium">Double Period Algebra 1</span>
            </li>
            <li>
              <span className="font-medium">Benchmark 40% &ndash; 54%:</span>{' '}
              Grade A/B &rarr; <span className="font-medium">Algebra 1</span>;
              Grade C &rarr;{' '}
              <span className="font-medium">Double Period Algebra 1</span>;
              Grade D/F &rarr;{' '}
              <span className="font-medium">Intro to Algebra</span>
            </li>
            <li>
              <span className="font-medium">Benchmark 0% &ndash; 39%:</span>{' '}
              Grade A/B/C &rarr;{' '}
              <span className="font-medium">Double Period Algebra 1</span>;
              Grade D/F &rarr;{' '}
              <span className="font-medium">Intro to Algebra</span>
            </li>
          </ul>
        </div>
      )}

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

      {groupedByPeriod.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          No students assigned to this teacher view.
        </div>
      ) : (
        groupedByPeriod.map(({ period, students: periodStudents }, periodIdx) => {
          const theme = getPeriodTheme(period, periodIdx);
          return (
          <section
            key={period}
            className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden ${theme.border}`}
          >
            <div className={`${theme.header} border-b border-slate-200 px-4 py-2.5 flex items-center justify-between`}>
              <h3 className="text-sm font-semibold text-slate-800">
                Period {period}
              </h3>
              <span className="text-xs text-slate-600 font-medium">
                {periodStudents.length} student
                {periodStudents.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 uppercase tracking-wider bg-slate-50/50">
                    <th className="py-2.5 px-4">Student</th>
                    <th className="py-2.5 px-3">Dest. HS</th>
                    <th className="py-2.5 px-3 text-right">Score %</th>
                    <th className="py-2.5 px-3">Math Grade</th>
                    <th className="py-2.5 px-3">Matrix Recommendation</th>
                    <th className="py-2.5 px-3">Teacher Recommendation</th>
                    <th className="py-2.5 px-4">Teacher Comments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodStudents.map((student) => {
                    const eff = getEffectiveValues(student);
                    const overridden = isPlacementOverride(
                      eff.recommendedPlacement,
                      eff.finalPlacement
                    );
                    const placementOptions = Array.from(
                      new Set([
                        ...PLACEMENT_COURSES,
                        ...(eff.finalPlacement ? [eff.finalPlacement] : []),
                      ])
                    );

                    return (
                      <tr
                        key={student.rowNumber}
                        className={`transition-colors ${
                          overridden
                            ? 'bg-rose-50 hover:bg-rose-100/80'
                            : eff.isDirty
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {student.lastName}, {student.firstName}
                          </div>
                          <div className="text-xs text-slate-500">
                            ID: {student.studentId || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {student.nextYearSchool || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-800 whitespace-nowrap">
                          {student.benchmarkScore !== null
                            ? `${student.benchmarkScore}%`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <select
                            aria-label={`Math grade for ${student.firstName} ${student.lastName}`}
                            value={eff.currentMathGrade}
                            onChange={(e) =>
                              updateDraft(student, {
                                currentMathGrade: e.target.value,
                              })
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          >
                            <option value="">--</option>
                            {MATH_GRADES.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <PlacementBadge placement={eff.recommendedPlacement} />
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Final placement for ${student.firstName} ${student.lastName}`}
                              value={eff.finalPlacement}
                              onChange={(e) =>
                                updateDraft(student, {
                                  finalPlacement: e.target.value,
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 ${
                                overridden
                                  ? 'border-purple-300 bg-purple-50 text-purple-900 focus:border-purple-500 focus:ring-purple-500'
                                  : 'border-slate-300 bg-white text-slate-800 focus:border-blue-500 focus:ring-blue-500'
                              }`}
                            >
                              <option value="">Select placement...</option>
                              {placementOptions.map((course) => (
                                <option key={course} value={course}>
                                  {course}
                                </option>
                              ))}
                            </select>
                            {overridden && (
                              <span
                                title={`Overrides recommendation (${eff.recommendedPlacement})`}
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-200"
                              >
                                Override
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 min-w-[220px]">
                          <textarea
                            rows={1}
                            aria-label={`Teacher comments for ${student.firstName} ${student.lastName}`}
                            value={eff.teacherComments}
                            ref={(el) => {
                              if (el) {
                                el.style.height = 'auto';
                                el.style.height = `${el.scrollHeight}px`;
                              }
                            }}
                            onChange={(e) => {
                              e.target.style.height = 'auto';
                              e.target.style.height = `${e.target.scrollHeight}px`;
                              updateDraft(student, {
                                teacherComments: e.target.value,
                              });
                            }}
                            placeholder="Optional comments..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none overflow-hidden break-words leading-relaxed"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          );
        })
      )}
    </div>
  );
}
