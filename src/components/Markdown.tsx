import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { forwardRef, useImperativeHandle, useMemo, useRef, type MouseEvent } from 'react';
import { toggleChecklistItem } from '../lib/md';
import { IconCheck, IconCopy } from './Icons';

marked.setOptions({ gfm: true, breaks: true });

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

function render(md: string): string {
  const raw = marked.parse(md, { async: false }) as string;
  const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'] });
  // wrap code blocks so we can add a copy button without touching marked
  // marked renders task-list checkboxes as disabled, which would swallow our clicks
  const live = clean.replace(/<input([^>]*?)\sdisabled(?:=""|="disabled")?([^>]*?)>/g, '<input$1$2>');
  return live.replace(/<pre>/g, '<div class="code"><button class="code-copy" type="button" aria-label="Copy code">Copy</button><pre>').replace(/<\/pre>/g, '</pre></div>');
}

export function MarkdownView({ source, onChange }: { source: string; onChange?: (next: string) => void }) {
  const html = useMemo(() => render(source), [source]);
  const ref = useRef<HTMLDivElement>(null);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      e.preventDefault();
      const boxes = Array.from(ref.current?.querySelectorAll('input[type="checkbox"]') ?? []);
      const nth = boxes.indexOf(el);
      if (nth >= 0 && onChange) onChange(toggleChecklistItem(source, nth));
      return;
    }
    if (el.classList.contains('code-copy')) {
      const code = el.parentElement?.querySelector('pre')?.textContent ?? '';
      void navigator.clipboard?.writeText(code).then(() => {
        el.textContent = 'Copied';
        window.setTimeout(() => (el.textContent = 'Copy'), 1200);
      });
    }
  };

  return (
    <div
      ref={ref}
      className={`md${onChange ? ' md-live' : ''}`}
      onClick={onClick}
      // sanitized by DOMPurify above
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export interface EditorHandle {
  focus: () => void;
}

interface EditorProps {
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
  placeholder?: string;
}

export const MarkdownEditor = forwardRef<EditorHandle, EditorProps>(function MarkdownEditor({ value, onChange, onDone, placeholder }, handle) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(handle, () => ({ focus: () => ta.current?.focus() }));

  const insert = (before: string, after = '', fallback = '') => {
    const el = ta.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const picked = value.slice(s, e) || fallback;
    onChange(value.slice(0, s) + before + picked + after + value.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + picked.length);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onDone();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onDone();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      insert('  ');
    } else if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      // continue a list: "- [ ] foo" + Enter -> "- [ ] "
      const el = e.currentTarget;
      const pos = el.selectionStart;
      const line = value.slice(value.lastIndexOf('\n', pos - 1) + 1, pos);
      const m = /^(\s*)([-*+]|\d+[.)])\s(\[[ xX]\]\s)?/.exec(line);
      if (m && pos === el.selectionEnd) {
        e.preventDefault();
        if (line.trim() === m[0].trim()) {
          // empty item: end the list
          const start = pos - line.length;
          onChange(value.slice(0, start) + '\n' + value.slice(pos));
          requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1));
        } else {
          const marker = /\d/.test(m[2]) ? `${parseInt(m[2], 10) + 1}${m[2].slice(-1)}` : m[2];
          const prefix = `\n${m[1]}${marker} ${m[3] ? '[ ] ' : ''}`;
          onChange(value.slice(0, pos) + prefix + value.slice(pos));
          requestAnimationFrame(() => el.setSelectionRange(pos + prefix.length, pos + prefix.length));
        }
      }
    }
  };

  return (
    <div className="editor">
      <div className="editor-bar" role="toolbar" aria-label="Formatting">
        <button type="button" onClick={() => insert('- [ ] ', '', 'item')} title="Checklist item">
          <IconCheck /> Checklist
        </button>
        <button type="button" onClick={() => insert('```\n', '\n```', 'code')} title="Code block">
          {'</>'} Code
        </button>
        <button type="button" onClick={() => insert('**', '**', 'bold')} title="Bold">
          <b>B</b>
        </button>
        <button type="button" onClick={() => insert('[', '](https://)', 'link')} title="Link">
          Link
        </button>
        <span className="editor-hint">
          <IconCopy width={12} height={12} /> Ctrl+Enter to finish
        </span>
      </div>
      <textarea
        ref={ta}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        spellCheck
        rows={8}
      />
    </div>
  );
});
