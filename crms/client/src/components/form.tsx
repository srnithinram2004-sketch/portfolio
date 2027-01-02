import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { ApiError } from '../lib/api';
import { localInput } from '../lib/format';
import { Modal, useFeedback } from './ui';

export interface Field {
  name: string; label: string;
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'datetime' | 'select' | 'textarea' | 'checkbox' | 'tags' | 'multi' | 'url';
  options?: (string | { value: string; label: string })[];
  required?: boolean; min?: number; max?: number; step?: number | 'any'; hint?: string; full?: boolean; disabled?: boolean; autoComplete?: string;
}
type Values = Record<string, any>;

const toInput = (f: Field, v: any) => {
  if (f.type === 'checkbox') return !!v;
  if (f.type === 'multi') return v ?? [];
  if (f.type === 'tags') return (v ?? []).join(', ');
  if (f.type === 'datetime') return localInput(v);
  if (f.type === 'date') return v ? String(v).slice(0, 10) : '';
  if (f.type === 'select') return v ?? (f.required ? (typeof f.options?.[0] === 'object' ? f.options[0].value : f.options?.[0]) ?? '' : '');
  return v ?? '';
};
const fromInput = (f: Field, v: any) => {
  if (f.type === 'tags') return String(v).split(',').map((s) => s.trim()).filter(Boolean);
  if (f.type === 'datetime') return v ? new Date(v).toISOString() : v;
  return v;
};

export function Form({ fields, initial = {}, submitLabel, onSubmit, onCancel, columns = true, resetOnSubmit }: {
  fields: Field[]; initial?: Values; submitLabel: string; onSubmit: (v: Values) => Promise<unknown>; onCancel?: () => void; columns?: boolean; resetOnSubmit?: boolean;
}) {
  const build = () => Object.fromEntries(fields.map((f) => [f.name, toInput(f, initial[f.name])]));
  const [values, setValues] = useState<Values>(build);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  const set = (k: string, v: any) => { setValues((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const empty = fields.find((f) => f.required && f.type === 'multi' && !values[f.name].length);
    if (empty) return setErrors({ [empty.name]: 'Select at least one' });
    setBusy(true);
    try {
      // Disabled fields are shown for reference only.
      await onSubmit(Object.fromEntries(fields.filter((f) => !f.disabled).map((f) => [f.name, fromInput(f, values[f.name])])));
      setErrors({});
      if (resetOnSubmit) setValues(build());
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fields);
      toast((err as Error).message, true);
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className={`grid gap-4 ${columns ? 'sm:grid-cols-2' : ''}`}>
      {fields.map((f) => {
        const id = `f-${f.name}`;
        const common = { id, name: f.name, required: f.required, disabled: f.disabled, className: 'field', 'aria-invalid': !!errors[f.name] };
        const wide = columns && (f.full || f.type === 'textarea' || f.type === 'multi') ? 'sm:col-span-2' : '';
        return (
          <div key={f.name} className={wide}>
            {f.type === 'checkbox' ? (
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input id={id} type="checkbox" className="size-4 accent-brand" checked={values[f.name]} disabled={f.disabled} onChange={(e) => set(f.name, e.target.checked)} />{f.label}
              </label>
            ) : (
              <>
                <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-muted">{f.label}{f.required && ' *'}</label>
                {f.type === 'textarea' ? <textarea {...common} rows={4} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
                  : f.type === 'select' ? (
                    <select {...common} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)}>
                      {!f.required && <option value="">—</option>}
                      {f.options?.map((o) => { const v = typeof o === 'string' ? o : o.value; return <option key={v} value={v}>{typeof o === 'string' ? o : o.label}</option>; })}
                    </select>
                  ) : f.type === 'multi' ? (
                    <div id={id} className="flex flex-wrap gap-2" role="group" aria-label={f.label}>
                      {f.options?.map((o) => { const v = typeof o === 'string' ? o : o.value; const on = values[f.name].includes(v);
                        return <button type="button" key={v} aria-pressed={on} disabled={f.disabled} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}
                          onClick={() => set(f.name, on ? values[f.name].filter((x: string) => x !== v) : [...values[f.name], v])}>{v}</button>; })}
                    </div>
                  ) : (
                    <input {...common} type={f.type === 'datetime' ? 'datetime-local' : f.type === 'tags' ? 'text' : f.type ?? 'text'} min={f.min} max={f.max} step={f.step}
                      autoComplete={f.autoComplete} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
                  )}
              </>
            )}
            {f.hint && <p className="mt-1 text-xs text-muted/80">{f.hint}</p>}
            {errors[f.name] && <p className="field-error">{errors[f.name]}</p>}
          </div>
        );
      })}
      <div className={`flex justify-end gap-2 pt-1 ${columns ? 'sm:col-span-2' : ''}`}>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
        <button className={`btn btn-primary ${onCancel ? '' : 'min-w-36'}`} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />}{submitLabel}</button>
      </div>
    </form>
  );
}

export interface FormSpec { title: string; fields: Field[]; initial?: Values; submitLabel: string; success: string; submit: (v: Values) => Promise<unknown> }

/** Renders the dialog for whichever form spec is active. */
export function FormModal({ spec, onClose, onDone }: { spec: FormSpec | null; onClose: () => void; onDone?: () => void }) {
  const { toast } = useFeedback();
  const [shown, setShown] = useState(spec);
  useEffect(() => { if (spec) setShown(spec); }, [spec]);
  const s = spec ?? shown;
  return (
    <Modal open={!!spec} onClose={onClose} title={s?.title ?? ''} wide={(s?.fields.length ?? 0) > 4}>
      {s && <Form key={s.title} fields={s.fields} initial={s.initial} submitLabel={s.submitLabel} columns={s.fields.length > 4} onCancel={onClose}
        onSubmit={async (v) => { await s.submit(v); toast(s.success); onClose(); onDone?.(); }} />}
    </Modal>
  );
}
