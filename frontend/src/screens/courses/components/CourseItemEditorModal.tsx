import { useEffect, useState } from 'react';
import {
  BookOpen,
  FileText,
  Link2,
  Loader2,
  Megaphone,
  Search,
  Upload,
  Video,
  X,
} from 'lucide-react';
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

const ITEM_TYPE_TABS: { type: CourseItemType; label: string; icon: typeof Megaphone }[] = [
  { type: 'ANNOUNCEMENT', label: 'Thông báo / Thông tin', icon: Megaphone },
  { type: 'FILE', label: 'Tài liệu (PDF/DOCX/XLSX...)', icon: FileText },
  { type: 'LINK', label: 'Đường dẫn / Link', icon: Link2 },
  { type: 'MEET_LINK', label: 'Link phòng học Online', icon: Video },
  { type: 'SYSTEM_RESOURCE', label: 'Học liệu NipponMaster', icon: BookOpen },
];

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
      linkedEntityId: itemType === 'SYSTEM_RESOURCE' ? linkedEntityId : null,
      linkedEntityType: itemType === 'SYSTEM_RESOURCE' ? linkedEntityType : null,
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={() => !saving && !uploading && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-5 my-8"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-on-surface">
            {editingItem ? 'Chỉnh sửa học liệu' : 'Thêm học liệu / hoạt động mới'}
          </h3>
          <button type="button" onClick={onClose} className="text-outline hover:text-on-surface cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Item Type Selector */}
        <div className="flex flex-wrap gap-1.5">
          {ITEM_TYPE_TABS.map((tab) => {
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
                  onClick={() => setResType(t)}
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
                  placeholder="Tìm kiếm học liệu trong hệ thống..."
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
                <p className="text-xs text-outline text-center py-4">Không tìm thấy học liệu phù hợp.</p>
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
              placeholder="VD: Đề cương môn học N3 / Thông báo buổi học tuần 1..."
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-on-surface mb-1">
              {itemType === 'ANNOUNCEMENT' ? 'Nội dung chi tiết (hiện trực tiếp trong thẻ)' : 'Ghi chú / hướng dẫn kèm theo (tùy chọn)'}
            </label>
            <textarea
              rows={itemType === 'ANNOUNCEMENT' ? 5 : 3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                itemType === 'ANNOUNCEMENT'
                  ? 'Giảng viên phụ trách: ...\nEmail: ...\nNhóm Zalo / Lưu ý cho học viên...'
                  : 'Mô tả ngắn hoặc yêu cầu đọc trước khi vào lớp...'
              }
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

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

        <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/40">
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
    </div>
  );
}
