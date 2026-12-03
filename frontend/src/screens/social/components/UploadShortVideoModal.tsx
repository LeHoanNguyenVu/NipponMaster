import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Film, Loader2, Upload, X } from 'lucide-react';
import { socialApi, type ShortVideo, type SubtitleCue } from '../../../api/socialApi';

interface UploadShortVideoModalProps {
  onClose: () => void;
  onUploaded: (video: ShortVideo) => void;
}

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_DURATION_SEC = 60;

const CATEGORIES = [
  { id: 'KAIWA', label: 'Hội thoại (Kaiwa)' },
  { id: 'PRONUNCIATION', label: 'Phát âm' },
  { id: 'KANJI_TIP', label: 'Mẹo nhớ Kanji' },
  { id: 'GRAMMAR_TIP', label: 'Mẹo ngữ pháp' },
  { id: 'CULTURE', label: 'Văn hóa Nhật' },
  { id: 'JLPT_HACK', label: 'Mẹo thi JLPT' },
];

async function extractVideoMetaAndThumb(file: File): Promise<{ durationSec: number; thumbBlob: Blob | null; thumbPreview: string | null }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    video.onloadedmetadata = () => {
      const duration = Math.round(video.duration || 0);
      if (duration > MAX_DURATION_SEC) {
        URL.revokeObjectURL(url);
        reject(new Error(`Video dài ${duration}s — vượt quá giới hạn tối đa ${MAX_DURATION_SEC} giây.`));
        return;
      }
      video.currentTime = Math.min(0.5, Math.max(0, (video.duration || 1) / 3));
    };

    video.onseeked = () => {
      try {
        const w = Math.min(540, video.videoWidth || 360);
        const h = Math.round((w * (video.videoHeight || 640)) / (video.videoWidth || 360));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            const preview = blob ? URL.createObjectURL(blob) : null;
            URL.revokeObjectURL(url);
            resolve({ durationSec: Math.round(video.duration || 0), thumbBlob: blob, thumbPreview: preview });
          },
          'image/jpeg',
          0.85
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve({ durationSec: Math.round(video.duration || 0), thumbBlob: null, thumbPreview: null });
      }
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không thể đọc tệp video. Vui lòng chọn MP4 hoặc WebM hợp lệ.'));
    };
  });
}

export default function UploadShortVideoModal({ onClose, onUploaded }: UploadShortVideoModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [thumbBlob, setThumbBlob] = useState<Blob | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [jlptTag, setJlptTag] = useState('N5');
  const [category, setCategory] = useState('KAIWA');
  const [subtitleJa, setSubtitleJa] = useState('');
  const [subtitleVi, setSubtitleVi] = useState('');

  const [analyzing, setAnalyzing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setError(null);

    if (!['video/mp4', 'video/webm'].includes(picked.type)) {
      setError('Chỉ hỗ trợ định dạng video MP4 hoặc WebM.');
      return;
    }
    if (picked.size > MAX_BYTES) {
      setError('Dung lượng video vượt quá 30MB.');
      return;
    }

    setAnalyzing(true);
    try {
      const meta = await extractVideoMetaAndThumb(picked);
      setFile(picked);
      setDurationSec(meta.durationSec);
      setThumbBlob(meta.thumbBlob);
      setThumbPreview(meta.thumbPreview);
      if (!title.trim()) {
        setTitle(picked.name.replace(/\.[^.]+$/, '').slice(0, 120));
      }
    } catch (err: any) {
      setError(err?.message || 'Tệp video không hợp lệ.');
      setFile(null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !title.trim() || uploading) return;
    setUploading(true);
    setError(null);
    try {
      const subtitles: SubtitleCue[] =
        subtitleJa.trim() || subtitleVi.trim()
          ? [
              {
                startSec: 0,
                endSec: Math.max(durationSec, 15),
                textJa: subtitleJa.trim(),
                textVi: subtitleVi.trim(),
              },
            ]
          : [];
      const created = await socialApi.uploadVideo({
        video: file,
        thumbnail: thumbBlob,
        title: title.trim(),
        description: description.trim() || undefined,
        durationSec,
        jlptTag: jlptTag || undefined,
        category,
        subtitles,
      });
      onUploaded(created);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Đăng thước phim thất bại.');
    } finally {
      setUploading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[210] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Đăng thước phim ngắn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-surface-container-lowest border border-outline-variant shadow-2xl p-5 space-y-4"
        style={{ borderRadius: '4px' }}
      >
        <div className="flex items-center justify-between pb-3 border-b border-outline-variant/50">
          <div className="flex items-center gap-2">
            <Film size={18} className="text-primary" />
            <h3 className="text-base font-bold text-on-surface font-serif">Đăng thước phim học tiếng Nhật</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm"
          onChange={handleFileChange}
          className="hidden"
        />

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* Video picker + auto-captured thumbnail */}
          <div className="flex items-center gap-3 p-3 bg-surface-container-low border border-dashed border-outline-variant">
            {thumbPreview ? (
              <img
                src={thumbPreview}
                alt="Thumbnail"
                className="w-16 h-24 object-cover border border-outline-variant shrink-0 bg-black"
              />
            ) : (
              <div className="w-16 h-24 bg-surface-container flex items-center justify-center text-outline shrink-0">
                <Film size={22} />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              {file ? (
                <>
                  <p className="font-bold text-on-surface truncate">{file.name}</p>
                  <p className="text-[11px] text-outline font-mono">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB · {durationSec}s (tối đa 60s)
                  </p>
                </>
              ) : (
                <p className="text-on-surface-variant">
                  Chọn video MP4/WebM ngắn (≤ 30MB, ≤ 60 giây). Ảnh bìa sẽ được tự chụp từ khung hình đầu.
                </p>
              )}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={analyzing || uploading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface-container-lowest border border-outline-variant font-bold text-on-surface hover:border-primary hover:text-primary cursor-pointer"
              >
                {analyzing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>{file ? 'Chọn video khác' : 'Chọn tệp video'}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block font-bold text-on-surface-variant mb-1">Tiêu đề thước phim *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              required
              placeholder="Ví dụ: Cách phát âm つ chuẩn người Nhật..."
              className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-on-surface-variant mb-1">Cấp độ JLPT</label>
              <select
                value={jlptTag}
                onChange={(e) => setJlptTag(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant/70 px-2.5 py-2 text-on-surface"
              >
                <option value="">Tất cả cấp độ</option>
                {['STARTER', 'N5', 'N4', 'N3', 'N2', 'N1'].map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-on-surface-variant mb-1">Danh mục</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant/70 px-2.5 py-2 text-on-surface"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-on-surface-variant mb-1">Mô tả ngắn (tùy chọn)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="Ghi chú thêm từ vựng hoặc ngữ cảnh..."
              className="w-full bg-surface-container-low border border-outline-variant/70 px-3 py-2 text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="p-3 bg-surface-container-low/70 border border-outline-variant/50 space-y-2">
            <p className="font-bold text-on-surface-variant">Phụ đề song ngữ JP–VI hiển thị trên video (tùy chọn)</p>
            <input
              type="text"
              value={subtitleJa}
              onChange={(e) => setSubtitleJa(e.target.value)}
              maxLength={200}
              placeholder="Câu tiếng Nhật (vd: 今日も一緒に頑張りましょう！)"
              className="w-full bg-surface-container-lowest border border-outline-variant/70 px-3 py-1.5 font-jp text-on-surface focus:outline-none focus:border-primary"
            />
            <input
              type="text"
              value={subtitleVi}
              onChange={(e) => setSubtitleVi(e.target.value)}
              maxLength={200}
              placeholder="Nghĩa tiếng Việt (vd: Hôm nay hãy cùng cố gắng nhé!)"
              className="w-full bg-surface-container-lowest border border-outline-variant/70 px-3 py-1.5 text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 text-rose-700 font-semibold">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant/40">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-on-surface-variant hover:bg-surface-container cursor-pointer font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!file || !title.trim() || uploading}
              className="px-5 py-2 bg-primary text-on-primary font-bold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              {uploading && <Loader2 size={14} className="animate-spin" />}
              <span>{uploading ? 'Đang tải lên...' : 'Đăng thước phim'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
