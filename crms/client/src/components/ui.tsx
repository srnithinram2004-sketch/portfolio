import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useMotionValue, useSpring } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Inbox, X, XCircle, type LucideIcon } from 'lucide-react';
import { title } from '../lib/format';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass p-5 ${className}`}>{children}</div>;
}

export function Section({ title: heading, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <motion.section initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 'some' }} className={`glass p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{heading}</h2>{action}</div>
      {children}
    </motion.section>
  );
}

export function PageHeader({ title: heading, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold sm:text-3xl">{heading}</h1>{subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}</div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

/** Card that leans toward the pointer for a sense of depth. */
export function Tilt({ children, className = '' }: { children: ReactNode; className?: string }) {
  const rx = useSpring(useMotionValue(0), { stiffness: 200, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 200, damping: 18 });
  return (
    <motion.div
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 800 }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const b = e.currentTarget.getBoundingClientRect();
        ry.set(((e.clientX - b.left) / b.width - 0.5) * 10);
        rx.set(-((e.clientY - b.top) / b.height - 0.5) * 10);
      }}
      onPointerLeave={() => { rx.set(0); ry.set(0); }}
      className={className}
    >{children}</motion.div>
  );
}

function Counter({ value, prefix = '', suffix = '' }: { value: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const decimals = Number.isInteger(value) ? 0 : 1;
  useEffect(() => {
    const write = (v: number) => { if (ref.current) ref.current.textContent = `${prefix}${v.toFixed(decimals)}${suffix}`; };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { write(value); return; }
    const c = animate(0, value, { duration: 0.9, ease: 'easeOut', onUpdate: write });
    return () => c.stop();
  }, [value, prefix, suffix, decimals]);
  return <span ref={ref}>{prefix}{value.toFixed(decimals)}{suffix}</span>;
}

export function Stat({ label, value, icon: Icon, prefix, suffix, hint, index = 0 }: { label: string; value: number; icon: LucideIcon; prefix?: string; suffix?: string; hint?: string; index?: number }) {
  const glows = ['#6d5efc', '#22c7e8', '#e24d8b', '#f2a600'];
  const glow = glows[index % glows.length];
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }}>
      <Tilt className="glass relative h-full overflow-hidden p-4 sm:p-5">
        <div className="absolute -right-8 -top-8 size-28 rounded-full opacity-30 blur-2xl" style={{ background: glow }} />
        <div className="mb-3 inline-flex size-10 items-center justify-center rounded-xl border border-white/10" style={{ background: `linear-gradient(145deg, ${glow}55, ${glow}14)`, boxShadow: `0 8px 18px -8px ${glow}` }}><Icon size={19} /></div>
        <div className="font-display text-2xl font-bold sm:text-3xl"><Counter value={value} prefix={prefix} suffix={suffix} /></div>
        <div className="mt-1 text-xs text-muted sm:text-sm">{label}</div>
        {hint && <div className="mt-1 text-xs text-muted/80">{hint}</div>}
      </Tilt>
    </motion.div>
  );
}

const tones: Record<string, string> = {
  good: 'bg-emerald-400/12 text-emerald-300 border-emerald-400/30', warn: 'bg-amber-400/12 text-amber-300 border-amber-400/30',
  bad: 'bg-red-400/12 text-red-300 border-red-400/30', info: 'bg-sky-400/12 text-sky-300 border-sky-400/30', plain: 'bg-white/5 text-slate-300 border-white/15',
};
const toneOf: Record<string, string> = {
  open: 'good', approved: 'good', accepted: 'good', selected: 'good', pass: 'good', active: 'good', verified: 'good', placed: 'good', eligible: 'good', confirmed: 'good',
  pending: 'warn', offered: 'warn', unverified: 'warn', rejected: 'bad', fail: 'bad', declined: 'bad', revoked: 'bad', inactive: 'bad', 'not eligible': 'bad',
  applied: 'info', shortlisted: 'info', aptitude: 'info', technical: 'info', hr: 'info',
};
export const Badge = ({ value }: { value: string }) => (
  <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[toneOf[value] ?? 'plain']}`}>{title(value)}</span>
);

export const Skeleton = ({ className = 'h-24' }: { className?: string }) => <div className={`skeleton ${className}`} />;
export const Loading = () => (
  <div className="space-y-4" role="status" aria-label="Loading"><Skeleton className="h-10 w-1/3" /><div className="grid gap-4 sm:grid-cols-3"><Skeleton /><Skeleton /><Skeleton /></div><Skeleton className="h-64" /></div>
);

export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted">
      <div className="flex size-12 items-center justify-center rounded-2xl border border-line bg-white/5"><Inbox size={22} /></div>
      {text}{children}
    </div>
  );
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="glass flex flex-col items-center gap-3 p-8 text-center">
      <AlertTriangle className="text-amber-300" /><p className="text-sm">{message}</p>
      {retry && <button className="btn btn-ghost" onClick={retry}>Try again</button>}
    </div>
  );
}

export function Modal({ open, onClose, title: heading, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; before?.focus(); };
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={heading}
            className={`glass max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 outline-none sm:rounded-b-[1.25rem] sm:p-6 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
            initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, opacity: 0 }}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{heading}</h2>
              <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X size={15} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body,
  );
}

interface Ask { title: string; body: string; confirm: string; danger?: boolean }
const Feedback = createContext<{ toast: (m: string, bad?: boolean) => void; confirm: (a: Ask) => Promise<boolean> }>(null!);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; bad: boolean }[]>([]);
  const [ask, setAsk] = useState<(Ask & { resolve: (v: boolean) => void }) | null>(null);
  const next = useRef(0);
  const toast = useCallback((message: string, bad = false) => {
    const id = ++next.current;
    setToasts((t) => [...t.slice(-3), { id, message, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((resolve) => setAsk({ ...a, resolve })), []);
  const done = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  return (
    <Feedback.Provider value={{ toast, confirm }}>
      {children}
      <Modal open={!!ask} onClose={() => done(false)} title={ask?.title ?? ''}>
        <p className="text-sm text-muted">{ask?.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={() => done(false)}>Cancel</button>
          <button className={`btn ${ask?.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => done(true)}>{ask?.confirm}</button>
        </div>
      </Modal>
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-end gap-2" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
              className="glass pointer-events-auto flex max-w-sm items-center gap-2 px-4 py-3 text-sm">
              {t.bad ? <XCircle size={18} className="shrink-0 text-red-300" /> : <CheckCircle2 size={18} className="shrink-0 text-emerald-300" />}{t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Feedback.Provider>
  );
}
export const useFeedback = () => useContext(Feedback);

/** Runs a mutation, reporting success or failure as a toast. */
export function useAction() {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, success: string, ask?: Ask) => {
    if (ask && !(await confirm(ask))) return false;
    setBusy(true);
    try { await work(); toast(success); return true; }
    catch (e) { toast((e as Error).message, true); return false; }
    finally { setBusy(false); }
  };
  return { run, busy };
}
