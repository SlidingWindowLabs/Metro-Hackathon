'use client';

import { useId, useRef, useState } from 'react';
import { Camera, RefreshCw, Trash2, UploadCloud } from 'lucide-react';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const TARGET_BYTES = 1024 * 1024;
const MAX_SIDE = 1600;

async function compressImage(file: File): Promise<Blob> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Use a JPEG, PNG or WebP photo.');
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const outType = file.type === 'image/png' ? 'image/jpeg' : file.type;
  for (const quality of [0.82, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outType, quality),
    );
    if (blob && blob.size <= TARGET_BYTES) return blob;
    if (blob && quality === 0.5 && blob.size <= MAX_UPLOAD_BYTES) return blob;
  }

  throw new Error('Photo is still over 2 MB after compression. Try a closer shot.');
}

export function PhotoPicker({
  kind,
  token,
  offerId,
  idempotencyKey,
  label,
  hint,
  initialUrl,
  initialPath,
  testId = 'photo-input',
  removeTestId = 'photo-remove',
  onStateChange,
}: {
  kind: 'request' | 'offer' | 'ops';
  token?: string;
  offerId?: string;
  idempotencyKey?: string;
  label: string;
  hint?: string;
  initialUrl?: string;
  initialPath?: string;
  testId?: string;
  removeTestId?: string;
  onStateChange: (state: {
    path?: string;
    busy: boolean;
    error?: string;
  }) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(initialUrl);
  const [path, setPath] = useState<string | undefined>(initialPath);
  const [status, setStatus] = useState<
    'idle' | 'compressing' | 'uploading' | 'done' | 'error'
  >(initialPath ? 'done' : 'idle');
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | undefined>();
  const [lastFile, setLastFile] = useState<File | null>(null);

  async function processFile(file: File) {
    setLastFile(file);
    setErrorMsg(undefined);
    setStatus('compressing');
    setProgress(20);
    onStateChange({ path: undefined, busy: true });

    try {
      const compressed = await compressImage(file);
      const localUrl = URL.createObjectURL(compressed);
      setPreviewUrl(localUrl);
      setStatus('uploading');
      setProgress(55);

      const signPayload =
        kind === 'request'
          ? {
              kind: 'request',
              ...(idempotencyKey ? { idempotencyKey } : {}),
              contentType: compressed.type || 'image/jpeg',
              size: compressed.size,
            }
          : kind === 'offer'
            ? {
                kind: 'offer',
                token,
                contentType: compressed.type || 'image/jpeg',
                size: compressed.size,
              }
            : {
                kind: 'ops',
                offerId,
                contentType: compressed.type || 'image/jpeg',
                size: compressed.size,
              };

      const signRes = await fetch('/api/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(signPayload),
      });
      const signJson = (await signRes.json()) as {
        ok: boolean;
        message?: string;
        data?: { path: string; signedUrl: string };
      };

      if (!signRes.ok || !signJson.ok || !signJson.data) {
        throw new Error(
          signJson.message ?? 'Could not start upload. Please try again.',
        );
      }

      setProgress(80);
      const putRes = await fetch(signJson.data.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': compressed.type || 'image/jpeg' },
        body: compressed,
      });
      if (!putRes.ok) {
        throw new Error('Photo upload failed on network. Please retry.');
      }

      setPath(signJson.data.path);
      setStatus('done');
      setProgress(100);
      onStateChange({ path: signJson.data.path, busy: false });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Photo upload failed. Try again.';
      setStatus('error');
      setErrorMsg(msg);
      setPath(undefined);
      onStateChange({ path: undefined, busy: false, error: msg });
    }
  }

  function handleRemove() {
    setPreviewUrl(undefined);
    setPath(undefined);
    setStatus('idle');
    setProgress(0);
    setErrorMsg(undefined);
    setLastFile(null);
    if (inputRef.current) inputRef.current.value = '';
    onStateChange({ path: undefined, busy: false });
  }

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-sm font-semibold text-slate-900">
        {label}
      </label>
      {hint ? <p className="text-xs text-slate-600">{hint}</p> : null}

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        data-testid={testId}
        className="visually-hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void processFile(f);
        }}
      />

      {!previewUrl ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-[#1D4ED8] hover:bg-blue-50/40"
        >
          <Camera className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <span>Take or choose a photo</span>
        </button>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center gap-3">
            {/* Plain img element per SDD 5.7 (never next/image for user uploads) */}
            <img
              src={previewUrl}
              alt="Selected part preview"
              width={72}
              height={72}
              className="h-18 w-18 rounded-lg border border-slate-200 object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-800">
                {status === 'compressing'
                  ? 'Compressing photo...'
                  : status === 'uploading'
                    ? 'Uploading...'
                    : status === 'done'
                      ? 'Photo ready'
                      : 'Upload failed'}
              </div>
              {status === 'compressing' || status === 'uploading' ? (
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-[#1D4ED8] transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  data-testid={removeTestId}
                  onClick={handleRemove}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove photo</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMsg ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <span>{errorMsg}</span>
          {lastFile ? (
            <button
              type="button"
              onClick={() => {
                void processFile(lastFile);
              }}
              className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      <input type="hidden" name="photoPath" value={path ?? ''} />
    </div>
  );
}
