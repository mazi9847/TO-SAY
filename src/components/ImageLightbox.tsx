import { useState } from 'react';
import { Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { isSafeUrl } from '../utils/helpers';

interface ImageLightboxProps {
  src: string;
  title: string;
  onClose: () => void;
}

export function ImageLightbox({ src, title, onClose }: ImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false);

  if (!isSafeUrl(src)) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between px-5 py-4 text-white border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-sm font-medium truncate max-w-md">{title || 'Image Preview'}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            title={zoomed ? 'Reset zoom' : 'Zoom in'}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
          <a
            href={`${src}${src.includes('?') ? '&' : '?'}download=1`}
            download={title || 'image'}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            title="Download image"
          >
            <Download className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            title="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6 overflow-auto">
        <img
          src={src}
          alt={title || 'Preview'}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={`max-h-[82vh] max-w-[92vw] rounded-xl object-contain transition-transform duration-200 cursor-zoom-in ${
            zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100'
          }`}
        />
      </div>
    </div>
  );
}
