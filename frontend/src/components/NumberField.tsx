import { useEffect, useState, type InputHTMLAttributes } from 'react';

/* A number input that lets the user type freely and only commits a cleaned
   value on blur or Enter, so a half-typed "1" never becomes the stake. */
export function NumberField({ value, onCommit, clean, ...rest }: {
  value: number;
  onCommit: (v: number) => void;
  clean: (raw: string) => number;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = clean(text);
    setText(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <input type="number" inputMode="decimal" {...rest} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
  );
}
