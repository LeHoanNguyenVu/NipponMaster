import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  RotateCcw,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { assessmentApi, type QuizAttemptDto, type QuizDetailDto } from '../../../api/assessmentApi';

interface CourseQuizPlayerModalProps {
  quizId: number;
  previewAsStudent?: boolean;
  onClose: () => void;
  onCompleted: () => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function CourseQuizPlayerModal({
  quizId,
  previewAsStudent,
  onClose,
  onCompleted,
}: CourseQuizPlayerModalProps) {
  const [quiz, setQuiz] = useState<QuizDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [taking, setTaking] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [remainingSec, setRemainingSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<QuizAttemptDto | null>(null);
  const startedAtRef = useRef<string | null>(null);
  const autoSubmittedRef = useRef(false);

  const loadQuiz = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await assessmentApi.getQuiz(quizId);
      setQuiz(data);
      if (data.myAttempts.length > 0) {
        setLatestResult(data.myAttempts[0]);
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tải bài Quiz');
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleSubmit = useCallback(async () => {
    if (!quiz || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await assessmentApi.submitQuiz(quiz.id, answers, startedAtRef.current || undefined);
      setLatestResult(result);
      setTaking(false);
      onCompleted();
      const updated = await assessmentApi.getQuiz(quiz.id);
      setQuiz(updated);
    } catch (err: any) {
      setError(err?.message || 'Không thể nộp bài Quiz');
    } finally {
      setSubmitting(false);
    }
  }, [quiz, submitting, answers, onCompleted]);

  const submitRef = useRef(handleSubmit);
  useEffect(() => {
    submitRef.current = handleSubmit;
  }, [handleSubmit]);

  // Một interval duy nhất chỉ phụ thuộc [taking], không reset khi học viên chọn đáp án
  useEffect(() => {
    if (!taking) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [taking]);

  // Tự động nộp đúng 1 lần khi hết giờ (an toàn với React StrictMode)
  useEffect(() => {
    if (taking && remainingSec === 0 && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void submitRef.current();
    }
  }, [taking, remainingSec]);

  const startAttempt = () => {
    if (!quiz) return;
    autoSubmittedRef.current = false;
    setAnswers({});
    setLatestResult(null);
    setRemainingSec(quiz.timeLimitMinutes * 60);
    startedAtRef.current = new Date().toISOString();
    setTaking(true);
  };

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const isTeacherPreview = Boolean(quiz?.canManage && !previewAsStudent);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={() => !taking && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between gap-3 bg-surface-container-low/60">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <ClipboardCheck size={14} /> Quiz kiểm tra kiến thức
            </div>
            <h3 className="text-base font-extrabold text-on-surface truncate">
              {quiz?.title || 'Đang tải Quiz...'}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {taking && (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-xs font-extrabold ${
                  remainingSec <= 60 ? 'bg-error/15 text-error animate-pulse' : 'bg-primary/12 text-primary'
                }`}
              >
                <Clock size={14} /> {formatTimer(remainingSec)}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (taking && !window.confirm('Bạn đang làm bài Quiz. Rời khỏi sẽ mất tiến trình chưa nộp?')) {
                  return;
                }
                onClose();
              }}
              className="p-1.5 rounded-lg text-outline hover:text-on-surface cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {loading ? (
            <div className="py-16 flex justify-center">
              <Loader2 size={24} className="animate-spin text-primary" />
            </div>
          ) : error && !quiz ? (
            <div className="p-6 text-center text-sm text-error font-semibold">{error}</div>
          ) : quiz ? (
            <>
              {error && (
                <div className="px-4 py-2.5 rounded-xl bg-error/10 border border-error/30 text-xs font-semibold text-error">
                  {error}
                </div>
              )}

              {/* Overview / Start Screen */}
              {!taking && (
                <div className="space-y-4">
                  {quiz.description && (
                    <p className="text-sm text-on-surface-variant whitespace-pre-line">{quiz.description}</p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                      <div className="text-outline">Số câu hỏi</div>
                      <div className="font-extrabold text-on-surface text-sm mt-0.5">{quiz.questions.length} câu</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                      <div className="text-outline">Thời gian</div>
                      <div className="font-extrabold text-on-surface text-sm mt-0.5">{quiz.timeLimitMinutes} phút</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                      <div className="text-outline">Điểm đạt</div>
                      <div className="font-extrabold text-on-surface text-sm mt-0.5">{quiz.passScore}%</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                      <div className="text-outline">Số lượt đã làm</div>
                      <div className="font-extrabold text-on-surface text-sm mt-0.5">
                        {quiz.attemptsUsed} / {quiz.maxAttempts}
                      </div>
                    </div>
                  </div>

                  {quiz.dueAt && (
                    <div className="text-xs text-amber-800 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2 font-semibold">
                      Hạn chót làm bài: {new Date(quiz.dueAt).toLocaleString('vi-VN')}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    {quiz.canAttempt && (
                      <button
                        type="button"
                        onClick={startAttempt}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95"
                      >
                        {quiz.attemptsUsed > 0 ? <RotateCcw size={14} /> : <ClipboardCheck size={14} />}
                        {quiz.attemptsUsed > 0 ? 'Làm lại bài Quiz' : 'Bắt đầu làm bài'}
                      </button>
                    )}
                    {!quiz.canAttempt && (
                      <span className="text-xs font-semibold text-outline">
                        Bạn đã sử dụng hết số lượt làm bài cho phép.
                      </span>
                    )}
                  </div>

                  {/* Latest Result & Feedback */}
                  {latestResult && (
                    <div className="space-y-3 pt-2 border-t border-outline-variant/40">
                      <div
                        className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          latestResult.passed
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-rose-500/10 border-rose-500/30'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Award
                            size={28}
                            className={latestResult.passed ? 'text-emerald-600' : 'text-rose-600'}
                          />
                          <div>
                            <div className="text-sm font-extrabold text-on-surface">
                              Kết quả: {latestResult.score}/{latestResult.maxScore} điểm ({latestResult.percent}%)
                            </div>
                            <div className="text-xs text-on-surface-variant">
                              {latestResult.passed ? 'Chúc mừng bạn đã đạt yêu cầu bài Quiz!' : `Cần tối thiểu ${quiz.passScore}% để đạt.`}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold self-start sm:self-center ${
                            latestResult.passed ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {latestResult.passed ? 'ĐẠT' : 'CHƯA ĐẠT'}
                        </span>
                      </div>

                      {latestResult.feedback.length > 0 && (
                        <div className="space-y-2.5">
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-on-surface-variant">
                            Chi tiết đáp án & giải thích
                          </h4>
                          {quiz.questions.map((q, idx) => {
                            const fb = latestResult.feedback.find((f) => f.questionId === q.id);
                            if (!fb) return null;
                            return (
                              <div
                                key={q.id}
                                className="p-3.5 rounded-xl bg-surface border border-outline-variant/50 space-y-2 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-bold text-on-surface">
                                    Câu {idx + 1}: {q.questionText}
                                  </div>
                                  {fb.correct ? (
                                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                                  ) : (
                                    <XCircle size={16} className="text-rose-600 shrink-0" />
                                  )}
                                </div>
                                <div className="space-y-1">
                                  {q.options.map((opt, optIdx) => {
                                    const isCorrectOpt = optIdx === fb.correctOptionIdx;
                                    const isChosen = optIdx === fb.selectedOptionIdx;
                                    return (
                                      <div
                                        key={optIdx}
                                        className={`px-2.5 py-1.5 rounded-lg border ${
                                          isCorrectOpt
                                            ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-900 font-bold'
                                            : isChosen && !isCorrectOpt
                                              ? 'bg-rose-500/12 border-rose-500/40 text-rose-800 line-through'
                                              : 'bg-surface-container-low/50 border-transparent text-on-surface-variant'
                                        }`}
                                      >
                                        {String.fromCharCode(65 + optIdx)}. {opt}
                                      </div>
                                    );
                                  })}
                                </div>
                                {fb.explanation && (
                                  <div className="text-[11px] text-primary bg-primary/8 px-3 py-2 rounded-lg">
                                    <strong>Giải thích:</strong> {fb.explanation}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Teacher key preview when not taking and no result shown */}
                  {isTeacherPreview && !latestResult && (
                    <div className="space-y-2.5 pt-2 border-t border-outline-variant/40">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-on-surface-variant">
                        Xem trước bộ câu hỏi (chế độ Giảng viên)
                      </h4>
                      {quiz.questions.map((q, idx) => (
                        <div key={q.id} className="p-3.5 rounded-xl bg-surface border border-outline-variant/50 space-y-1.5 text-xs">
                          <div className="font-bold text-on-surface">
                            Câu {idx + 1} ({q.points}đ): {q.questionText}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {q.options.map((opt, optIdx) => (
                              <div
                                key={optIdx}
                                className={`px-2.5 py-1.5 rounded-lg border ${
                                  optIdx === q.correctOptionIdx
                                    ? 'bg-emerald-500/12 border-emerald-500/40 font-bold text-emerald-800'
                                    : 'bg-surface-container-low border-outline-variant/30 text-on-surface-variant'
                                }`}
                              >
                                {String.fromCharCode(65 + optIdx)}. {opt}
                              </div>
                            ))}
                          </div>
                          {q.explanation && (
                            <p className="text-[11px] text-on-surface-variant italic">Giải thích: {q.explanation}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Attempt History */}
                  {quiz.myAttempts.length > 1 && (
                    <div className="pt-2 border-t border-outline-variant/40 space-y-2">
                      <h4 className="text-xs font-extrabold text-on-surface-variant uppercase">Lịch sử các lần làm</h4>
                      <div className="space-y-1.5">
                        {quiz.myAttempts.map((att, i) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => setLatestResult(att)}
                            className={`w-full px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
                              latestResult?.id === att.id
                                ? 'border-primary bg-primary/8 font-bold'
                                : 'border-outline-variant/40 bg-surface hover:bg-surface-container-low'
                            }`}
                          >
                            <span>Lần {quiz.myAttempts.length - i} • {new Date(att.submittedAt).toLocaleString('vi-VN')}</span>
                            <span className={att.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                              {att.score}/{att.maxScore} ({att.percent}%)
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Active Quiz Taking View */}
              {taking && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs">
                    <span className="font-bold text-on-surface">
                      Đã chọn {answeredCount} / {quiz.questions.length} câu
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {quiz.questions.map((q, idx) => (
                        <span
                          key={q.id}
                          className={`w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-bold ${
                            answers[q.id] !== undefined
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface border border-outline-variant text-outline'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      ))}
                    </div>
                  </div>

                  {quiz.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl bg-surface border border-outline-variant/50 space-y-2.5"
                    >
                      <div className="text-sm font-bold text-on-surface">
                        <span className="text-primary mr-1">Câu {idx + 1}.</span>
                        {q.questionText}
                        <span className="ml-2 text-[11px] font-normal text-outline">({q.points} điểm)</span>
                      </div>
                      <div className="space-y-1.5">
                        {q.options.map((opt, optIdx) => {
                          const checked = answers[q.id] === optIdx;
                          return (
                            <label
                              key={optIdx}
                              className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                                checked
                                  ? 'border-primary bg-primary/10 text-on-surface font-bold'
                                  : 'border-outline-variant/50 bg-surface-container-lowest text-on-surface-variant hover:border-primary/40'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${q.id}`}
                                checked={checked}
                                onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                className="accent-primary"
                              />
                              <span>
                                <strong>{String.fromCharCode(65 + optIdx)}.</strong> {opt}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        {taking && quiz && (
          <div className="px-6 py-3.5 border-t border-outline-variant/40 bg-surface-container-low/60 flex items-center justify-between">
            <span className="text-xs text-on-surface-variant">
              Đã trả lời <strong>{answeredCount}/{quiz.questions.length}</strong> câu
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {submitting ? 'Đang chấm điểm...' : 'Nộp bài Quiz'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
