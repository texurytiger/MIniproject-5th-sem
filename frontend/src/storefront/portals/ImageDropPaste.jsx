import { useState } from 'react';
import Icon from '../../app/Icons';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const EXT_MAP = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export default function ImageDropPaste({
  imageUrl,
  fallback,
  uploading = false,
  disabled = false,
  maxMb = 5,
  variant = 'product',
  onFile,
  onRemove,
  onError,
}) {
  const [dragging, setDragging] = useState(false);

  function pickImageFromClipboardItems(items) {
    if (!items) return null;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type && item.type.startsWith('image/')) {
        return item.getAsFile();
      }
    }
    return null;
  }

  function handlePaste(e) {
    if (disabled || uploading) return;
    const file = pickImageFromClipboardItems(e.clipboardData && e.clipboardData.items);
    if (file) {
      e.preventDefault();
      onFile(file);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) onFile(file);
  }

  async function handleClipboardButton() {
    if (disabled || uploading) return;
    if (!navigator.clipboard || !navigator.clipboard.read) {
      if (onError) onError('Clipboard button is not supported here. Click this box and press Ctrl+V instead.');
      return;
    }
    try {
      const entries = await navigator.clipboard.read();
      for (const entry of entries) {
        const mime = entry.types.find((t) => ALLOWED_TYPES.includes(t));
        if (mime) {
          const blob = await entry.getType(mime);
          const ext = EXT_MAP[mime] || 'png';
          const file = new File([blob], `pasted-image.${ext}`, { type: mime });
          onFile(file);
          return;
        }
      }
      if (onError) onError('No PNG, JPG, or WebP image found in clipboard.');
    } catch {
      if (onError) onError('Clipboard access was blocked. Click this box and press Ctrl+V to paste.');
    }
  }

  const previewClass = variant === 'product' ? 'drop-paste-preview' : `img-prev ${variant} drop-paste-preview`;

  return (
    <div
      className={`drop-paste-zone ${dragging ? 'dragging' : ''} ${disabled ? 'is-disabled' : ''}`}
      tabIndex={disabled ? -1 : 0}
      onPaste={handlePaste}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !uploading) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div className={previewClass}>
        {imageUrl ? (
          <img src={imageUrl} alt="Preview" />
        ) : (
          fallback
        )}
      </div>

      <div className="drop-paste-actions">
        <label className={`btn small primary ${disabled || uploading ? 'disabled' : ''}`}>
          <Icon name="edit" />{uploading ? 'Uploading' : imageUrl ? 'Replace photo' : 'Upload photo'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            disabled={disabled || uploading}
            onChange={(e) => {
              const file = e.target.files && e.target.files[0];
              if (file) onFile(file);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          className="btn small"
          disabled={disabled || uploading}
          onClick={handleClipboardButton}
        >
          Paste image
        </button>
        {imageUrl && onRemove && (
          <button type="button" className="btn small" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>

      <small className="drop-paste-hint">
        Drag, upload, or press Ctrl+V to paste PNG, JPG, or WebP up to {maxMb} MB.
      </small>
    </div>
  );
}

