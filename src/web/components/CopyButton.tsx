import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type CopyState = 'idle' | 'copying' | 'copied' | 'error';

interface CopyButtonProps {
  text: string | (() => string | Promise<string>);
  label?: string;
  copiedLabel?: string;
  className?: string;
  disabled?: boolean;
}

async function writeClipboard(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to the legacy path when clipboard permission is unavailable.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
  if (!copied) throw new Error('Clipboard copy failed');
}

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  className = 'btn btn--ghost',
  disabled = false,
}: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const scheduleReset = (delay: number): void => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), delay);
  };

  const handleClick = async (): Promise<void> => {
    if (state === 'copying') return;
    setState('copying');
    try {
      const value = typeof text === 'function' ? await text() : text;
      await writeClipboard(value);
      setState('copied');
      scheduleReset(2200);
    } catch {
      setState('error');
      scheduleReset(4000);
    }
  };

  const visibleLabel =
    state === 'copied' ? copiedLabel : state === 'error' ? 'Copy failed' : state === 'copying' ? 'Copying…' : label;

  return (
    <>
      <button
        type="button"
        className={`${className} copy-button`}
        onClick={() => void handleClick()}
        disabled={disabled || state === 'copying'}
        data-state={state}
      >
        {state === 'copied' ? (
          <Check size={15} strokeWidth={2.4} aria-hidden />
        ) : (
          <Copy size={15} strokeWidth={2.2} aria-hidden />
        )}
        <span>{visibleLabel}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === 'copied'
          ? 'Copied to clipboard.'
          : state === 'error'
            ? 'Copy failed. Select the text and copy it manually.'
            : ''}
      </span>
    </>
  );
}
