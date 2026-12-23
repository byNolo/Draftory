import { count } from './metrics';
import { useEffect, useRef, useState } from 'react';
import { drawCard } from './share-card';
import type { ShareResult } from './share-result';
import './share.css';

export default function ShareSeason({ result }: { result: ShareResult }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="share-season"
        onClick={() => {
          count(
            result.daily
              ? result.daily.practice
                ? 'practice_share'
                : 'daily_share'
              : 'share',
            result.year,
          );
          setOpen(true);
        }}
      >
        <svg
          width="18"
          height="18"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 15V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2" />
        </svg>
        Share results
      </button>
      {open && <ShareDialog result={result} close={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({
  result,
  close,
}: {
  result: ShareResult;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File>();
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState(false);
  const [failed, setFailed] = useState(false);
  const [snapshot] = useState(result);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    let active = true;
    const canvas = preview.current!;
    const png = new Promise<Blob | null>((resolve) => {
      drawCard(canvas, snapshot);
      canvas.toBlob(resolve, 'image/png');
    });
    void png
      .then((blob) => {
        if (!active) return;
        if (blob)
          setFile(new File([blob], snapshot.filename, { type: 'image/png' }));
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      el.close();
    };
  }, [snapshot]);
  const native =
    !!file &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [file] });
  const imageCopy =
    typeof ClipboardItem !== 'undefined' &&
    !!navigator.clipboard?.write &&
    (ClipboardItem.supports?.('image/png') ?? true);
  async function copyImage() {
    if (!file) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': file }),
      ]);
      setMessage('Image copied. Paste it into Discord.');
    } catch {
      setMessage(
        'Clipboard unavailable. Save the PNG and attach it in Discord.',
      );
    }
  }
  async function copyText() {
    try {
      await navigator.clipboard.writeText(snapshot.text);
      setMessage('Text copied. Paste it into Discord.');
    } catch {
      setManual(true);
      setMessage('Select and copy the text below.');
    }
  }
  async function share() {
    if (!file) return;
    try {
      setMessage('');
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError'))
        setMessage('Sharing unavailable. Save the PNG instead.');
    }
  }
  function save() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = snapshot.filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    setMessage('Attach the saved PNG in Discord.');
  }
  return (
    <dialog
      ref={ref}
      className="share-dialog"
      aria-labelledby="share-heading"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <header>
          <h3 id="share-heading">Share results</h3>
          <button aria-label="Close sharing" onClick={close}>
            ×
          </button>
        </header>
        <canvas
          hidden={failed || manual}
          ref={preview}
          role="img"
          aria-label={snapshot.text}
        />
        {manual && (
          <textarea
            readOnly
            aria-label="Discord message"
            value={snapshot.text}
            onFocus={(e) => e.target.select()}
          />
        )}
        <p role="status">
          {message ||
            (snapshot.daily
              ? 'Copy text hides your lineup. The image includes picks.'
              : null) ||
            (failed
              ? 'Image unavailable. Share your results as text.'
              : imageCopy
                ? 'Copy the card and paste it into Discord.'
                : 'Save the card and attach it in Discord.')}
        </p>
        <div className="share-actions">
          {!failed && imageCopy && (
            <button
              className="primary"
              disabled={!file}
              onClick={() => void copyImage()}
            >
              Copy image
            </button>
          )}
          {!failed && (
            <button
              className={imageCopy ? '' : 'primary'}
              disabled={!file}
              onClick={save}
            >
              Save PNG
            </button>
          )}
          {manual ? (
            <button
              onClick={() => {
                setManual(false);
                setMessage('');
              }}
            >
              Back to card
            </button>
          ) : (
            <button onClick={() => void copyText()}>
              {snapshot.daily ? 'Copy spoiler-free text' : 'Copy text'}
            </button>
          )}
        </div>
        {native && (
          <button className="native-share" onClick={() => void share()}>
            Share to another app…
          </button>
        )}
      </div>
    </dialog>
  );
}
