import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { selectView, type ViewId } from './lib/graph';
import { useStore } from './store';
import type { Task } from './types';

export type Dialog =
  | { kind: 'help' }
  | { kind: 'settings' }
  | { kind: 'tableSettings' }
  | { kind: 'confirm'; title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }
  | { kind: 'prompt'; title: string; label: string; initial?: string; confirmLabel: string; onSubmit: (v: string) => void }
  | { kind: 'repeat'; taskId: string }
  | { kind: 'bulk' }
  | { kind: 'signOut' };

interface Ui {
  view: ViewId;
  setView: (v: ViewId) => void;
  nodeFilter: string | null;
  setNodeFilter: (id: string | null) => void;
  search: string;
  setSearch: (s: string) => void;
  selectedId: string | null;
  select: (id: string | null) => void;
  detailOpen: boolean;
  openDetail: (id?: string) => void;
  closeDetail: () => void;
  visible: Task[];
  captureRef: RefObject<HTMLInputElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  descRef: RefObject<{ focus: () => void } | null>;
  captureOpen: boolean;
  setCaptureOpen: (b: boolean) => void;
  focusCapture: () => void;
  drawerOpen: boolean;
  setDrawerOpen: (b: boolean) => void;
  dialog: Dialog | null;
  openDialog: (d: Dialog) => void;
  closeDialog: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const Ctx = createContext<Ui | null>(null);

export function useUi(): Ui {
  const u = useContext(Ctx);
  if (!u) throw new Error('UiProvider missing');
  return u;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const { table, prefs } = useStore();
  const [view, setViewState] = useState<ViewId>('today');
  const [nodeFilter, setNodeFilterState] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const captureRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const descRef = useRef<{ focus: () => void } | null>(null);

  const validFilter = nodeFilter && table.nodes.some((n) => n.id === nodeFilter) ? nodeFilter : null;

  const visible = useMemo(
    () => (view === 'nodes' ? [] : selectView(table, view, { nodeFilter: validFilter, includeConnected: prefs.includeConnected, search })),
    [table, view, validFilter, prefs.includeConnected, search],
  );

  const setView = useCallback((v: ViewId) => {
    setViewState(v);
    setDrawerOpen(false);
    setDetailOpen(false);
  }, []);

  const setNodeFilter = useCallback((id: string | null) => {
    setNodeFilterState(id);
    setDrawerOpen(false);
  }, []);

  const select = useCallback((id: string | null) => setSelectedId(id), []);
  const openDetail = useCallback((id?: string) => {
    if (id) setSelectedId(id);
    setDetailOpen(true);
  }, []);
  const closeDetail = useCallback(() => setDetailOpen(false), []);

  const focusCapture = useCallback(() => {
    setCaptureOpen(true);
    // wait a frame so the mobile capture bar is mounted and visible
    requestAnimationFrame(() => captureRef.current?.focus());
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const task = table.tasks.find((t) => t.id === selectedId);
  const value: Ui = {
    view,
    setView,
    nodeFilter: validFilter,
    setNodeFilter,
    search,
    setSearch,
    selectedId: task ? selectedId : null,
    select,
    detailOpen: detailOpen && !!task,
    openDetail,
    closeDetail,
    visible,
    captureRef,
    searchRef,
    descRef,
    captureOpen,
    setCaptureOpen,
    focusCapture,
    drawerOpen,
    setDrawerOpen,
    dialog,
    openDialog: setDialog,
    closeDialog: () => setDialog(null),
    toast,
    showToast,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
