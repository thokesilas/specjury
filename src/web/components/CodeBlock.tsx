import type { ReactNode } from 'react';
import { CopyButton } from './CopyButton';

interface CodeBlockProps {
  code: string;
  label?: string;
  copyLabel?: string;
  className?: string;
  children?: ReactNode;
}

export function CodeBlock({ code, label = 'Code', copyLabel = 'Copy', className = '' }: CodeBlockProps) {
  return (
    <div className={`code-block ${className}`.trim()}>
      <div className="code-block__bar">
        <span className="code-block__label">{label}</span>
        <CopyButton text={code} label={copyLabel} className="btn btn--tiny btn--ghost" />
      </div>
      <pre tabIndex={0} aria-label={`${label} code sample`}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
