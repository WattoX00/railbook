import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

export interface PickerOption {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  lead?: ReactNode;
}

interface Props {
  options: PickerOption[];
  placeholder: string;
  onPick: (id: string) => void;
  /** when set, typing text that matches no option offers to create it */
  onCreate?: (text: string) => void;
  createLabel?: (text: string) => string;
  ariaLabel: string;
}

/** A small type-to-filter combobox. Arrow keys + Enter, Esc to close. */
export function Picker({ options, placeholder, onPick, onCreate, createLabel, ariaLabel }: Props) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    return options.filter((o) => !q || `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(q)).slice(0, 30);
  }, [options, text]);

  const canCreate = !!onCreate && text.trim().length > 0 && !options.some((o) => o.label.toLowerCase() === text.trim().toLowerCase());
  const rows = canCreate ? [...filtered, { id: '__create__', label: createLabel ? createLabel(text.trim()) : `Create “${text.trim()}”` }] : filtered;

  useEffect(() => setActive(0), [text]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const choose = (id: string) => {
    if (id === '__create__') onCreate?.(text.trim());
    else onPick(id);
    setText('');
    setOpen(false);
  };

  return (
    <div className="picker" ref={box}>
      <input
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(rows.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter') {
            const row = rows[active];
            if (row && !('disabled' in row && row.disabled)) {
              e.preventDefault();
              choose(row.id);
            }
          } else if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open && rows.length > 0 && (
        <ul className="picker-list" id={listId} role="listbox">
          {rows.map((o, i) => {
            const opt = o as PickerOption;
            return (
              <li
                key={o.id}
                role="option"
                aria-selected={i === active}
                aria-disabled={opt.disabled}
                className={`${i === active ? 'on' : ''}${opt.disabled ? ' off' : ''}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  if (!opt.disabled) choose(o.id);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {opt.lead}
                <span className="picker-label">{o.label}</span>
                {opt.hint && <span className="picker-hint">{opt.hint}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
