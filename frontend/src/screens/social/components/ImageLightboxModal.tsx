import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { SocialMediaItem } from '../../../api/socialApi';

interface ImageLightboxModalProps {
  images: SocialMediaItem[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}

export default function ImageLightboxModal({
  images,
  index,
  onChangeIndex,
  onClose,
}: ImageLightboxModalProps) {
  const current = images[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) onChangeIndex(index - 1);
      if (e.key === 'ArrowRight' && index < images.length - 1) onChangeIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, images.length, onChangeIndex, onClose]);

  if (!current) return null;

  // Render qua Portal vào document.body để không bị cắt bởi transform của <main> hay overflow của PostCard
  return createPortal(
    <div
      className="fixed inset-0 z-[200] bg-black/88 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh bài viết"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Đóng"
        className="absolute top-4 right-4 p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full transition-colors cursor-pointer"
      >
        <X size={20} />
      </button>

      {images.length > 1 && index > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index - 1);
          }}
          aria-label="Ảnh trước"
          className="absolute left-4 p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full transition-colors cursor-pointer"
        >
          <ChevronLeft size={24} />
        </button>
      )}

      <img
        src={current.url}
        alt={current.alt || 'Ảnh bài viết'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] max-w-[92vw] object-contain shadow-2xl select-none"
      />

      {images.length > 1 && index < images.length - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index + 1);
          }}
          aria-label="Ảnh tiếp theo"
          className="absolute right-4 p-2.5 bg-white/15 hover:bg-white/25 text-white rounded-full transition-colors cursor-pointer"
        >
          <ChevronRight size={24} />
        </button>
      )}

      {images.length > 1 && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 bg-black/65 text-white text-xs font-mono rounded-full">
          {index + 1} / {images.length}
        </div>
      )}
    </div>,
    document.body
  );
}
