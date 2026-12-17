import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Mic,
  Send,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  assessmentApi,
  type AssignmentDetailDto,
  type SubmissionDto,
} from '../../../api/assessmentApi';

interface CourseAssignmentModalProps {
  assignmentId: number;
  previewAsStudent?: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

function isAudioExt(ext?: string | null): boolean {
  return Boolean(ext && ['MP3', 'WAV', 'M4A', 'WEBM'].includes(ext.toUpperCase()));
}

export default function CourseAssignmentModal({
  assignmentId,
  previewAsStudent,
  onClose,
  onUpdated,
}: CourseAssignmentModalProps) {
  const [assignment, setAssignment] = useState<AssignmentDetailDto | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Student submit state
  const [textAnswer, setTextAnswer] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Kaiwa Audio Recorder state (MediaRecorder -> WebM)
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const previewUrlRef = useRef<string | null>(null);

  // Teacher grading drawer state
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'GRADED' | 'NOT_SUBMITTED'>('ALL');
  const [selectedSub, setSelectedSub] = useState<SubmissionDto | null>(null);
  const [gradeScore, setGradeScore] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await assessmentApi.getAssignment(assignmentId);
      setAssignment(detail);
      if (detail.mySubmission?.textAnswer) {
        setTextAnswer(detail.mySubmission.textAnswer);
      }
      if (detail.canManage && !previewAsStudent) {
        const list = await assessmentApi.listSubmissions(assignmentId);
        setSubmissions(list);
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tải thông tin bài tập');
    } finally {
      setLoading(false);
    }
  }, [assignmentId, previewAsStudent]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Chỉ dọn dẹp micro, MediaRecorder và blob URL khi component unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!mountedRef.current) return;
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `kaiwa-${Date.now()}.webm`, { type: 'audio/webm' });
        setSelectedFile(file);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const nextUrl = URL.createObjectURL(blob);
        previewUrlRef.current = nextUrl;
        setRecordedPreviewUrl(nextUrl);
      };

      recorder.start();
      setRecordSec(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      setError('Không thể truy cập micro. Vui lòng cấp quyền micro hoặc tải lên tệp âm thanh có sẵn (.mp3/.wav/.m4a).');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setRecordedPreviewUrl(null);
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignment) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await assessmentApi.submitAssignment(assignment.id, textAnswer, selectedFile);
      setSuccessMsg('Đã nộp bài tập thành công!');
      clearSelectedFile();
      onUpdated();
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Không thể nộp bài tập');
    } finally {
      setSubmitting(false);
    }
  };

  const openGradeDrawer = (sub: SubmissionDto) => {
    setSelectedSub(sub);
    setGradeScore(sub.score !== null && sub.score !== undefined ? String(sub.score) : '');
    setGradeFeedback(sub.teacherFeedback || '');
    setError(null);
    setSuccessMsg(null);
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSub?.id || !assignment) return;
    const parsedScore = Number(gradeScore);
    if (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > assignment.maxScore) {
      setError(`Điểm phải từ 0 đến ${assignment.maxScore}`);
      return;
    }
    setSavingGrade(true);
    setError(null);
    try {
      const updated = await assessmentApi.gradeSubmission(selectedSub.id, parsedScore, gradeFeedback);
      setSelectedSub(updated);
      setSubmissions((prev) => prev.map((s) => (s.studentId === updated.studentId ? updated : s)));
      setSuccessMsg(`Đã chấm ${updated.score}/${assignment.maxScore} cho ${updated.studentName}`);
      onUpdated();
    } catch (err: any) {
      setError(err?.message || 'Không thể lưu điểm');
    } finally {
      setSavingGrade(false);
    }
  };

  const filteredSubs = useMemo(() => {
    return submissions.filter((s) => {
      if (filterStatus === 'ALL') return true;
      if (filterStatus === 'PENDING') return s.status === 'SUBMITTED' || s.status === 'LATE';
      return s.status === filterStatus;
    });
  }, [submissions, filterStatus]);

  const isTeacherMode = Boolean(assignment?.canManage && !previewAsStudent);
  const mySub = assignment?.mySubmission ?? null;
  const isGraded = mySub?.status === 'GRADED';
  const showTextBox = assignment && (assignment.submissionType === 'TEXT' || assignment.submissionType === 'BOTH');
  const showFileUpload = assignment && assignment.submissionType !== 'TEXT';
  const showAudioRecorder = assignment && (assignment.submissionType === 'AUDIO' || assignment.submissionType === 'BOTH');

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between gap-3 bg-surface-container-low/60">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <FileText size={14} />
              {assignment?.submissionType === 'AUDIO' ? 'Bài tập luyện nói Kaiwa' : 'Bài tập khóa học'}
            </div>
            <h3 className="text-base font-extrabold text-on-surface truncate">
              {assignment?.title || 'Đang tải bài tập...'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-outline hover:text-on-surface cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-16 flex justify-center">
              <Loader2 size={24} className="animate-spin text-primary" />
            </div>
          ) : assignment ? (
            <>
              {error && (
                <div className="px-4 py-2.5 rounded-xl bg-error/10 border border-error/30 text-xs font-semibold text-error">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-xs font-semibold text-emerald-800">
                  {successMsg}
                </div>
              )}

              {/* Assignment Prompt */}
              <div className="p-4 rounded-2xl bg-surface border border-outline-variant/50 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                    Thang điểm: {assignment.maxScore}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-bold">
                    Hình thức: {assignment.submissionType}
                  </span>
                  {assignment.dueAt && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 font-bold">
                      <Clock size={12} /> Hạn nộp: {new Date(assignment.dueAt).toLocaleString('vi-VN')}
                    </span>
                  )}
                </div>
                {assignment.instructions && (
                  <p className="text-sm text-on-surface whitespace-pre-line leading-relaxed pt-1">
                    {assignment.instructions}
                  </p>
                )}
              </div>

              {/* --- STUDENT SUBMISSION VIEW --- */}
              {!isTeacherMode && (
                <div className="space-y-4">
                  {/* Graded Feedback Banner */}
                  {mySub && isGraded && (
                    <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold text-emerald-800 flex items-center gap-1.5">
                          <CheckCircle2 size={18} /> Giảng viên đã chấm bài
                        </span>
                        <span className="text-lg font-extrabold text-emerald-700">
                          {mySub.score} / {assignment.maxScore}
                        </span>
                      </div>
                      {mySub.teacherFeedback && (
                        <div className="text-xs text-on-surface bg-surface-container-lowest/80 p-3 rounded-xl border border-emerald-500/20 whitespace-pre-line">
                          <strong>Nhận xét:</strong> {mySub.teacherFeedback}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Existing submission preview */}
                  {mySub && (
                    <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-outline-variant/40 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-on-surface">
                          Bài đã nộp ({mySub.submittedAt ? new Date(mySub.submittedAt).toLocaleString('vi-VN') : ''})
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 font-bold text-[10px]">
                          {mySub.status}
                        </span>
                      </div>
                      {mySub.fileUrl && (
                        <div className="space-y-1.5">
                          {isAudioExt(mySub.fileExt) && (
                            <audio controls src={mySub.fileUrl} className="w-full h-9" />
                          )}
                          <a
                            href={mySub.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-primary font-bold hover:underline"
                          >
                            <Download size={13} /> {mySub.fileName || 'Tải tệp đã nộp'}
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Submit / Resubmit form */}
                  {!isGraded && (
                    <form onSubmit={handleStudentSubmit} className="space-y-4">
                      {showTextBox && (
                        <div>
                          <label className="block text-xs font-bold text-on-surface mb-1">
                            Nội dung bài làm (Văn bản)
                          </label>
                          <textarea
                            rows={5}
                            value={textAnswer}
                            onChange={(e) => setTextAnswer(e.target.value)}
                            placeholder="Nhập bài làm tiếng Nhật hoặc câu trả lời của bạn..."
                            className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface"
                          />
                        </div>
                      )}

                      {showAudioRecorder && (
                        <div className="p-4 rounded-xl bg-violet-500/8 border border-violet-500/25 space-y-2.5">
                          <div className="text-xs font-extrabold text-violet-900 flex items-center gap-1.5">
                            <Mic size={14} /> Ghi âm luyện nói Kaiwa trực tiếp trên trình duyệt
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {!recording ? (
                              <button
                                type="button"
                                onClick={startRecording}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer hover:opacity-95"
                              >
                                <Mic size={14} /> Bắt đầu ghi âm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={stopRecording}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer animate-pulse"
                              >
                                <Square size={13} /> Dừng ghi ({recordSec}s)
                              </button>
                            )}
                            {recordedPreviewUrl && (
                              <audio controls src={recordedPreviewUrl} className="h-9 flex-1 min-w-[200px]" />
                            )}
                          </div>
                        </div>
                      )}

                      {showFileUpload && (
                        <div className="space-y-2">
                          <label className="block text-xs font-bold text-on-surface">
                            Đính kèm tệp bài làm (PDF, DOCX, ảnh, MP3/WAV/M4A/WEBM — tối đa 15MB)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-bold text-on-surface hover:border-primary cursor-pointer">
                              <Upload size={14} className="text-primary" /> Chọn tệp từ máy
                              <input
                                type="file"
                                accept=".pdf,.docx,.xlsx,.pptx,.txt,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.webm"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    clearSelectedFile();
                                    setSelectedFile(f);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {selectedFile && (
                              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-bold">
                                <span className="truncate max-w-[220px]">{selectedFile.name}</span>
                                <button type="button" onClick={clearSelectedFile} className="cursor-pointer hover:text-error">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submitting || recording}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
                        >
                          {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                          {submitting ? 'Đang nộp...' : mySub ? 'Cập nhật bài nộp' : 'Nộp bài tập'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* --- TEACHER GRADING VIEW --- */}
              {isTeacherMode && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-on-surface">
                        Danh sách nộp bài ({assignment.submittedCount}/{assignment.totalStudents} đã nộp • {assignment.gradedCount} đã chấm)
                      </div>
                      <div className="flex gap-1 text-[11px]">
                        {(
                          [
                            ['ALL', 'Tất cả'],
                            ['PENDING', 'Chờ chấm'],
                            ['GRADED', 'Đã chấm'],
                            ['NOT_SUBMITTED', 'Chưa nộp'],
                          ] as const
                        ).map(([k, label]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setFilterStatus(k)}
                            className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
                              filterStatus === k
                                ? 'bg-primary text-on-primary'
                                : 'bg-surface-container-low text-on-surface-variant'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                      {filteredSubs.map((sub) => (
                        <button
                          key={sub.studentId}
                          type="button"
                          onClick={() => openGradeDrawer(sub)}
                          className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            selectedSub?.studentId === sub.studentId
                              ? 'border-primary bg-primary/8'
                              : 'border-outline-variant/50 bg-surface hover:bg-surface-container-low'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-on-surface truncate">{sub.studentName}</div>
                              <div className="text-[11px] text-outline truncate">{sub.studentEmail}</div>
                            </div>
                            <div className="text-right shrink-0">
                              {sub.score !== null ? (
                                <span className="text-xs font-extrabold text-emerald-700">
                                  {sub.score}/{assignment.maxScore}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] font-bold text-on-surface-variant">
                                  {sub.status === 'NOT_SUBMITTED'
                                    ? 'Chưa nộp'
                                    : sub.status === 'LATE'
                                      ? 'Nộp muộn'
                                      : 'Chờ chấm'}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      ))}
                      {filteredSubs.length === 0 && (
                        <p className="text-xs text-outline italic py-6 text-center">Không có học viên phù hợp bộ lọc.</p>
                      )}
                    </div>
                  </div>

                  {/* Right Drawer: Inspect & Grade */}
                  <div className="lg:col-span-6 p-4 rounded-2xl bg-surface border border-outline-variant/50 space-y-3">
                    {!selectedSub ? (
                      <div className="py-16 text-center text-xs text-outline">
                        Chọn 1 học viên ở danh sách bên trái để xem bài làm và chấm điểm.
                      </div>
                    ) : selectedSub.status === 'NOT_SUBMITTED' ? (
                      <div className="py-12 text-center space-y-1">
                        <div className="text-sm font-bold text-on-surface">{selectedSub.studentName}</div>
                        <p className="text-xs text-outline">Học viên chưa nộp bài tập này.</p>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveGrade} className="space-y-3">
                        <div className="flex items-center justify-between border-b border-outline-variant/40 pb-2">
                          <div>
                            <div className="text-sm font-extrabold text-on-surface">{selectedSub.studentName}</div>
                            <div className="text-[11px] text-outline">
                              Nộp lúc: {selectedSub.submittedAt ? new Date(selectedSub.submittedAt).toLocaleString('vi-VN') : '—'}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                            {selectedSub.status}
                          </span>
                        </div>

                        {selectedSub.textAnswer && (
                          <div className="p-3 rounded-xl bg-surface-container-low text-xs text-on-surface whitespace-pre-line max-h-40 overflow-y-auto">
                            {selectedSub.textAnswer}
                          </div>
                        )}

                        {selectedSub.fileUrl && (
                          <div className="space-y-1.5">
                            {isAudioExt(selectedSub.fileExt) && (
                              <audio controls src={selectedSub.fileUrl} className="w-full h-9" />
                            )}
                            <a
                              href={selectedSub.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:underline"
                            >
                              <Download size={13} /> {selectedSub.fileName || 'Tải tệp đính kèm'}
                            </a>
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-outline-variant/40">
                          <div>
                            <label className="block text-[11px] font-bold text-on-surface mb-1">
                              Điểm (/{assignment.maxScore}) *
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={assignment.maxScore}
                              required
                              value={gradeScore}
                              onChange={(e) => setGradeScore(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-sm font-bold text-on-surface"
                            />
                          </div>
                          <div className="col-span-2">
                            <label className="block text-[11px] font-bold text-on-surface mb-1">
                              Nhận xét gửi học viên
                            </label>
                            <textarea
                              rows={2}
                              value={gradeFeedback}
                              onChange={(e) => setGradeFeedback(e.target.value)}
                              placeholder="Phát âm rõ, chú ý trợ từ に..."
                              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingGrade}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
                          >
                            {savingGrade ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                            {savingGrade ? 'Đang lưu...' : 'Lưu điểm & Gửi thông báo'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
