import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  FileText,
  Link2,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  assessmentApi,
  type AssignmentSubmissionType,
  type QuizQuestionInput,
} from '../../../api/assessmentApi';
import {
  courseApi,
  type CourseItem,
  type CourseItemType,
  type SystemResourceOption,
  type UpsertItemPayload,
} from '../../../api/courseApi';

interface CourseItemEditorModalProps {
  classroomId: number;
  sectionId: number;
  editingItem?: CourseItem | null;
  onClose: () => void;
  onSaved: () => void;
}

const ITEM_TYPE_TABS: { type: CourseItemType; label: string; icon: typeof Megaphone; createOnly?: boolean }[] = [
  { type: 'ANNOUNCEMENT', label: 'Thông báo / Thông tin', icon: Megaphone },
  { type: 'FILE', label: 'Tài liệu (PDF/DOCX/XLSX...)', icon: FileText },
  { type: 'LINK', label: 'Đường dẫn / Link', icon: Link2 },
  { type: 'MEET_LINK', label: 'Link phòng học Online', icon: Video },
  { type: 'SYSTEM_RESOURCE', label: 'Học liệu NipponMaster', icon: BookOpen },
  { type: 'QUIZ', label: 'Quiz trắc nghiệm', icon: ClipboardCheck, createOnly: true },
  { type: 'ASSIGNMENT', label: 'Bài tập / Kaiwa', icon: FileCheck2, createOnly: true },
];

function emptyQuestion(): QuizQuestionInput {
  return {
    questionText: '',
    options: ['', '', '', ''],
    correctOptionIdx: 0,
    explanation: '',
    points: 1,
  };
}

export default function CourseItemEditorModal({
  classroomId,
  sectionId,
  editingItem,
  onClose,
  onSaved,
}: CourseItemEditorModalProps) {
  const [itemType, setItemType] = useState<CourseItemType>(editingItem?.itemType || 'ANNOUNCEMENT');
  const [title, setTitle] = useState(editingItem?.title || '');
  const [content, setContent] = useState(editingItem?.content || '');
  const [externalUrl, setExternalUrl] = useState(editingItem?.externalUrl || '');
  const [fileUrl, setFileUrl] = useState(editingItem?.fileUrl || '');
  const [fileName, setFileName] = useState(editingItem?.fileName || '');
  const [fileExt, setFileExt] = useState(editingItem?.fileExt || '');
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(editingItem?.fileSizeBytes ?? null);
  const [linkedEntityId, setLinkedEntityId] = useState<number | null>(editingItem?.linkedEntityId ?? null);
  const [linkedEntityType, setLinkedEntityType] = useState<string>(editingItem?.linkedEntityType || 'READING');
  const [visible, setVisible] = useState<boolean>(editingItem ? editingItem.visible : true);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quiz builder state (Phase 5)
  const [quizTimeLimit, setQuizTimeLimit] = useState(15);
  const [quizMaxAttempts, setQuizMaxAttempts] = useState(2);
  const [quizPassScore, setQuizPassScore] = useState(60);
  const [quizDueLocal, setQuizDueLocal] = useState('');
  const [quizShowAnswers, setQuizShowAnswers] = useState(true);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionInput[]>([emptyQuestion()]);

  // Assignment builder state (Phase 5)
  const [assignSubmissionType, setAssignSubmissionType] = useState<AssignmentSubmissionType>('BOTH');
  const [assignMaxScore, setAssignMaxScore] = useState(100);
  const [assignDueLocal, setAssignDueLocal] = useState('');
  const [assignAllowLate, setAssignAllowLate] = useState(true);

  // System resource picker state
  const [resType, setResType] = useState<'READING' | 'EXAM' | 'GRAMMAR' | 'KANJI'>(
    (['READING', 'EXAM', 'GRAMMAR', 'KANJI'].includes(editingItem?.linkedEntityType || '')
      ? (editingItem?.linkedEntityType as 'READING' | 'EXAM' | 'GRAMMAR' | 'KANJI')
      : 'READING')
  );
  const [resQuery, setResQuery] = useState('');
  const [resOptions, setResOptions] = useState<SystemResourceOption[]>([]);
  const [loadingRes, setLoadingRes] = useState(false);

  useEffect(() => {
    if (itemType !== 'SYSTEM_RESOURCE') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingRes(true);
      try {
        const list = await courseApi.searchSystemResources(resType, resQuery.trim());
        if (active) setResOptions(list);
      } catch {
        if (active) setResOptions([]);
      } finally {
        if (active) setLoadingRes(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [itemType, resType, resQuery]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await courseApi.uploadMaterial(classroomId, file);
      setFileUrl(uploaded.fileUrl);
      setFileName(uploaded.fileName);
      setFileExt(uploaded.fileExt);
      setFileSizeBytes(uploaded.fileSizeBytes);
      if (!title.trim()) {
        const stripped = uploaded.fileName.replace(/\.[^.]+$/, '');
        setTitle(stripped || uploaded.fileName);
      }
    } catch (err: any) {
      setError(err?.message || 'Tải tệp lên thất bại. Kiểm tra định dạng (PDF/DOCX/XLSX/PPTX/MP3/JPG/PNG) & dung lượng ≤ 20MB.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSelectResource = (opt: SystemResourceOption) => {
    setLinkedEntityId(opt.id);
    setLinkedEntityType(opt.type);
    setExternalUrl(opt.route);
    setTitle(opt.title);
    if (!content.trim() && opt.subtitle) {
      setContent(opt.subtitle);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Vui lòng nhập tiêu đề học liệu');
      return;
    }

    // Create Quiz (Phase 5)
    if (!editingItem && itemType === 'QUIZ') {
      const cleanedQuestions: QuizQuestionInput[] = [];
      for (let i = 0; i < quizQuestions.length; i++) {
        const q = quizQuestions[i];
        if (!q.questionText.trim()) {
          setError(`Câu hỏi số ${i + 1} không được để trống`);
          return;
        }
        const nonEmptyOpts = q.options.map((o) => o.trim()).filter(Boolean);
        if (nonEmptyOpts.length < 2) {
          setError(`Câu hỏi số ${i + 1} cần ít nhất 2 đáp án`);
          return;
        }
        if (q.correctOptionIdx < 0 || q.correctOptionIdx >= nonEmptyOpts.length) {
          setError(`Vui lòng chọn đáp án đúng hợp lệ cho câu hỏi số ${i + 1}`);
          return;
        }
        cleanedQuestions.push({
          questionText: q.questionText.trim(),
          options: nonEmptyOpts,
          correctOptionIdx: q.correctOptionIdx,
          explanation: q.explanation?.trim() || undefined,
          points: q.points || 1,
        });
      }
      setSaving(true);
      try {
        await assessmentApi.createQuiz(classroomId, sectionId, {
          title: title.trim(),
          description: content.trim() || undefined,
          timeLimitMinutes: quizTimeLimit,
          maxAttempts: quizMaxAttempts,
          passScore: quizPassScore,
          dueAt: quizDueLocal ? new Date(quizDueLocal).toISOString() : null,
          showAnswersAfterSubmit: quizShowAnswers,
          visible,
          questions: cleanedQuestions,
        });
        onSaved();
        onClose();
      } catch (err: any) {
        setError(err?.message || 'Không thể tạo bài Quiz');
      } finally {
        setSaving(false);
      }
      return;
    }

    // Create Assignment (Phase 5)
    if (!editingItem && itemType === 'ASSIGNMENT') {
      setSaving(true);
      try {
        await assessmentApi.createAssignment(classroomId, sectionId, {
          title: title.trim(),
          instructions: content.trim() || undefined,
          submissionType: assignSubmissionType,
          maxScore: assignMaxScore,
          dueAt: assignDueLocal ? new Date(assignDueLocal).toISOString() : null,
          allowLate: assignAllowLate,
          visible,
        });
        onSaved();
        onClose();
      } catch (err: any) {
        setError(err?.message || 'Không thể giao bài tập');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (itemType === 'FILE' && !fileUrl) {
      setError('Vui lòng tải lên một tệp tài liệu trước khi lưu');
      return;
    }
    if ((itemType === 'LINK' || itemType === 'MEET_LINK') && !externalUrl.trim()) {
      setError('Vui lòng nhập đường dẫn URL hợp lệ (https://... hoặc #/meet/...)');
      return;
    }

    const payload: UpsertItemPayload = {
      itemType,
      title: title.trim(),
      content: content.trim() || undefined,
      fileUrl: itemType === 'FILE' ? fileUrl : null,
      fileName: itemType === 'FILE' ? fileName : null,
      fileExt: itemType === 'FILE' ? fileExt : null,
      fileSizeBytes: itemType === 'FILE' ? fileSizeBytes : null,
      externalUrl: itemType === 'LINK' || itemType === 'MEET_LINK' || itemType === 'SYSTEM_RESOURCE'
        ? (externalUrl.trim() || null)
        : null,
      linkedEntityId:
        itemType === 'SYSTEM_RESOURCE' || itemType === 'QUIZ' || itemType === 'ASSIGNMENT'
          ? linkedEntityId
          : null,
      linkedEntityType:
        itemType === 'SYSTEM_RESOURCE' || itemType === 'QUIZ' || itemType === 'ASSIGNMENT'
          ? linkedEntityType
          : null,
      visible,
    };

    setSaving(true);
    try {
      if (editingItem) {
        await courseApi.updateItem(editingItem.id, payload);
      } else {
        await courseApi.createItem(sectionId, payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể lưu học liệu');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !saving && !uploading && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-outline-variant/40 flex items-center justify-between shrink-0">
          <h3 className="text-lg font-extrabold text-on-surface">
            {editingItem ? 'Chỉnh sửa học liệu' : 'Thêm học liệu / hoạt động mới'}
          </h3>
          <button type="button" onClick={onClose} className="text-outline hover:text-on-surface cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto flex-1">

        {/* Item Type Selector */}
        <div className="flex flex-wrap gap-1.5">
          {ITEM_TYPE_TABS.filter((tab) => !editingItem || !tab.createOnly).map((tab) => {
            const Icon = tab.icon;
            const active = itemType === tab.type;
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => {
                  setItemType(tab.type);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary border-primary shadow-2xs'
                    : 'bg-surface border-outline-variant/60 text-on-surface-variant hover:border-primary/40'
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-error-container/30 border border-error/40 text-xs font-semibold text-error">
            {error}
          </div>
        )}

        {/* System Resource Picker (Proposal 4) */}
        {itemType === 'SYSTEM_RESOURCE' && (
          <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['READING', 'EXAM', 'GRAMMAR', 'KANJI'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setResType(t);
                    setResQuery('');
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    resType === t
                      ? 'bg-secondary text-white'
                      : 'bg-surface border border-outline-variant/60 text-on-surface-variant'
                  }`}
                >
                  {t === 'READING' ? 'Luyện Đọc' : t === 'EXAM' ? 'Đề JLPT' : t === 'GRAMMAR' ? 'Ngữ Pháp' : 'Kanji'}
                </button>
              ))}
              <div className="relative flex-1 min-w-[180px]">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-outline" />
                <input
                  type="text"
                  value={resQuery}
                  onChange={(e) => setResQuery(e.target.value)}
                  placeholder={
                    resType === 'READING'
                      ? 'Tìm bài đọc còn hạn (N5, tiêu đề)...'
                      : resType === 'EXAM'
                        ? 'Tìm đề JLPT (N5, 2022)...'
                        : resType === 'GRAMMAR'
                          ? 'Tìm bài ngữ pháp (N5, Bài 1, わけ)...'
                          : 'Tìm chương / chữ Kanji (N5, Nhật)...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-outline-variant bg-surface text-xs text-on-surface"
                />
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {loadingRes ? (
                <div className="py-6 flex justify-center text-xs text-outline gap-2">
                  <Loader2 size={15} className="animate-spin" /> Đang tìm học liệu...
                </div>
              ) : resOptions.length === 0 ? (
                <p className="text-xs text-outline text-center py-4">
                  {resType === 'READING'
                    ? 'Không có bài đọc nào còn trong thời hạn 7 ngày phù hợp (Admin có thể xuất bản bài mới ở mục Quản lý Bài đọc).'
                    : 'Không tìm thấy học liệu phù hợp.'}
                </p>
              ) : (
                resOptions.map((opt) => {
                  const selected = linkedEntityId === opt.id && linkedEntityType === opt.type;
                  return (
                    <button
                      key={`${opt.type}-${opt.id}`}
                      type="button"
                      onClick={() => handleSelectResource(opt)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-primary/10 border-primary text-primary font-bold'
                          : 'bg-surface border-outline-variant/40 hover:border-primary/40 text-on-surface'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{opt.title}</div>
                        {opt.subtitle && <div className="text-[11px] text-on-surface-variant truncate">{opt.subtitle}</div>}
                      </div>
                      {opt.jlptLevel && (
                        <span className="px-2 py-0.5 rounded bg-surface-container-high text-[10px] font-bold shrink-0">
                          {opt.jlptLevel}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* File Upload Zone */}
        {itemType === 'FILE' && (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-on-surface">
              Tệp tài liệu (PDF, DOCX, XLSX, PPTX, MP3, WAV, JPG, PNG, TXT — tối đa 20MB) *
            </label>
            <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-outline-variant hover:border-primary/60 bg-surface cursor-pointer transition-colors">
              {uploading ? (
                <>
                  <Loader2 size={22} className="animate-spin text-primary" />
                  <span className="text-xs font-semibold text-primary">Đang kiểm tra bảo mật & tải tệp lên Supabase...</span>
                </>
              ) : (
                <>
                  <Upload size={22} className="text-primary" />
                  <span className="text-xs font-semibold text-on-surface">
                    {fileName ? `Đã tải lên: ${fileName} (${fileExt})` : 'Bấm để chọn tệp tài liệu từ máy tính'}
                  </span>
                  {fileSizeBytes ? (
                    <span className="text-[11px] text-on-surface-variant">
                      Dung lượng: {(fileSizeBytes / 1024).toFixed(1)} KB — Bấm lại nếu muốn thay tệp khác
                    </span>
                  ) : null}
                </>
              )}
              <input
                type="file"
                className="hidden"
                disabled={uploading}
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.webm"
                onChange={handleFileChange}
              />
            </label>
          </div>
        )}

        {/* External / Meet URL */}
        {(itemType === 'LINK' || itemType === 'MEET_LINK') && (
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">
              {itemType === 'MEET_LINK' ? 'Link phòng học Online (HTTPS hoặc #/meet/...) *' : 'Đường dẫn liên kết (HTTPS) *'}
            </label>
            <input
              type="text"
              required
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder={itemType === 'MEET_LINK' ? 'https://meet.google.com/... hoặc #/meet/nippon-n3' : 'https://...'}
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        )}

        {/* Common Title & Content */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">Tiêu đề hiển thị *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                itemType === 'QUIZ'
                  ? 'VD: Mini-Quiz Tuần 1 — Trợ từ に / で'
                  : itemType === 'ASSIGNMENT'
                    ? 'VD: Bài tập luyện nói Kaiwa giới thiệu bản thân'
                    : 'VD: Đề cương môn học N3 / Thông báo buổi học tuần 1...'
              }
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">
              {itemType === 'ANNOUNCEMENT'
                ? 'Nội dung chi tiết (hiện trực tiếp trong thẻ)'
                : itemType === 'ASSIGNMENT'
                  ? 'Đề bài & Hướng dẫn nộp bài'
                  : 'Ghi chú / hướng dẫn kèm theo (tùy chọn)'}
            </label>
            <textarea
              rows={itemType === 'ANNOUNCEMENT' || itemType === 'ASSIGNMENT' ? 4 : 3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                itemType === 'ANNOUNCEMENT'
                  ? 'Giảng viên phụ trách: ...\nEmail: ...\nNhóm Zalo / Lưu ý cho học viên...'
                  : itemType === 'ASSIGNMENT'
                    ? 'Yêu cầu học viên viết đoạn văn 150 chữ hoặc thu âm bài nói 1 phút...'
                    : 'Mô tả ngắn hoặc yêu cầu đọc trước khi vào lớp...'
              }
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          {/* Quiz Builder Fields */}
          {!editingItem && itemType === 'QUIZ' && (
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  <label className="block font-bold text-on-surface mb-1">Thời gian (phút)</label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={quizTimeLimit}
                    onChange={(e) => setQuizTimeLimit(Number(e.target.value) || 15)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface"
                  />
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Số lượt tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={quizMaxAttempts}
                    onChange={(e) => setQuizMaxAttempts(Number(e.target.value) || 2)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface"
                  />
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Điểm đạt (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={quizPassScore}
                    onChange={(e) => setQuizPassScore(Number(e.target.value) || 60)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface"
                  />
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Hạn chót (tùy chọn)</label>
                  <input
                    type="datetime-local"
                    value={quizDueLocal}
                    onChange={(e) => setQuizDueLocal(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-outline-variant bg-surface text-[11px]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={quizShowAnswers}
                  onChange={(e) => setQuizShowAnswers(e.target.checked)}
                  className="accent-primary"
                />
                Hiển thị đáp án & giải thích ngay sau khi học viên nộp bài
              </label>

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {quizQuestions.map((q, qIdx) => (
                  <div key={qIdx} className="p-3 rounded-xl bg-surface border border-outline-variant/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-primary">Câu hỏi {qIdx + 1}</span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 text-[11px]">
                          Điểm:
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={q.points || 1}
                            onChange={(e) => {
                              const next = [...quizQuestions];
                              next[qIdx] = { ...q, points: Number(e.target.value) || 1 };
                              setQuizQuestions(next);
                            }}
                            className="w-12 px-1.5 py-0.5 rounded border border-outline-variant bg-surface-container-lowest text-center"
                          />
                        </label>
                        {quizQuestions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setQuizQuestions(quizQuestions.filter((_, i) => i !== qIdx))}
                            className="text-outline hover:text-error cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={q.questionText}
                      onChange={(e) => {
                        const next = [...quizQuestions];
                        next[qIdx] = { ...q, questionText: e.target.value };
                        setQuizQuestions(next);
                      }}
                      placeholder="Nhập nội dung câu hỏi tiếng Nhật / ngữ pháp..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correctOptionIdx === optIdx}
                            onChange={() => {
                              const next = [...quizQuestions];
                              next[qIdx] = { ...q, correctOptionIdx: optIdx };
                              setQuizQuestions(next);
                            }}
                            title="Chọn làm đáp án đúng"
                            className="accent-primary"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const next = [...quizQuestions];
                              const opts = [...q.options];
                              opts[optIdx] = e.target.value;
                              next[qIdx] = { ...q, options: opts };
                              setQuizQuestions(next);
                            }}
                            placeholder={`Đáp án ${String.fromCharCode(65 + optIdx)}${optIdx < 2 ? ' *' : ''}`}
                            className="flex-1 px-2 py-1 rounded-lg border border-outline-variant bg-surface-container-lowest"
                          />
                        </div>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={q.explanation || ''}
                      onChange={(e) => {
                        const next = [...quizQuestions];
                        next[qIdx] = { ...q, explanation: e.target.value };
                        setQuizQuestions(next);
                      }}
                      placeholder="Giải thích đáp án (tùy chọn)"
                      className="w-full px-2.5 py-1 rounded-lg border border-outline-variant/60 bg-surface-container-lowest text-[11px]"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setQuizQuestions([...quizQuestions, emptyQuestion()])}
                className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                <Plus size={14} /> Thêm câu hỏi mới
              </button>
            </div>
          )}

          {/* Assignment Builder Fields */}
          {!editingItem && itemType === 'ASSIGNMENT' && (
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-on-surface mb-1">Hình thức nộp bài</label>
                  <select
                    value={assignSubmissionType}
                    onChange={(e) => setAssignSubmissionType(e.target.value as AssignmentSubmissionType)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface"
                  >
                    <option value="BOTH">Văn bản + Tệp / Ghi âm</option>
                    <option value="TEXT">Chỉ văn bản</option>
                    <option value="FILE">Nộp tệp (PDF/DOCX/Ảnh)</option>
                    <option value="AUDIO">Ghi âm luyện nói Kaiwa</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Thang điểm tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={assignMaxScore}
                    onChange={(e) => setAssignMaxScore(Number(e.target.value) || 100)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface"
                  />
                </div>
                <div>
                  <label className="block font-bold text-on-surface mb-1">Hạn nộp (hiện lên Lịch)</label>
                  <input
                    type="datetime-local"
                    value={assignDueLocal}
                    onChange={(e) => setAssignDueLocal(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-outline-variant bg-surface text-[11px]"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignAllowLate}
                  onChange={(e) => setAssignAllowLate(e.target.checked)}
                  className="accent-primary"
                />
                Cho phép học viên nộp muộn sau hạn (sẽ gắn nhãn Nộp muộn)
              </label>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
              className="rounded border-outline-variant accent-primary"
            />
            Hiển thị ngay cho học viên trong lớp
          </label>
        </div>
        </div>

        <div className="px-6 py-4 flex justify-end gap-2 border-t border-outline-variant/40 bg-surface-container-low/40 shrink-0">
          <button
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-on-surface-variant cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Đang lưu...' : editingItem ? 'Lưu thay đổi' : 'Thêm vào chương'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
