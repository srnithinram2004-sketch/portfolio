import type { Request, Response, NextFunction } from 'express';
import { z, ZodError } from 'zod';
import mongoose from 'mongoose';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export const fail = (status: number, message: string): never => { throw new HttpError(status, message); };
export const notFound = (what = 'Record') => new HttpError(404, `${what} not found`);

export const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const param = (req: Request, name = 'id') => {
  const r = oid.safeParse(req.params[name]);
  if (!r.success) throw notFound();
  return r.data;
};

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  q: z.string().max(100).default(''),
  sort: z.string().max(40).default(''),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const search = (q: string) => new RegExp(escapeRegex(q.trim()), 'i');

/** Sorts, filters and paginates rows that have already been joined. Suits campus-scale data. */
export function paginate<T>(rows: T[], query: z.infer<typeof listQuery>, fields: string[], sortable: string[]) {
  const get = (row: any, path: string) => path.split('.').reduce((v, k) => v?.[k], row);
  let out = rows;
  if (query.q.trim()) {
    const rx = search(query.q);
    out = out.filter((r) => fields.some((f) => rx.test(String(get(r, f) ?? ''))));
  }
  if (query.sort && sortable.includes(query.sort)) {
    const dir = query.order === 'asc' ? 1 : -1;
    out = [...out].sort((a, b) => {
      const x = get(a, query.sort), y = get(b, query.sort);
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
      if (x instanceof Date && y instanceof Date) return (x.getTime() - y.getTime()) * dir;
      return String(x ?? '').localeCompare(String(y ?? '')) * dir;
    });
  }
  const total = out.length;
  return {
    items: out.slice((query.page - 1) * query.limit, query.page * query.limit),
    total, page: query.page, pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const fields = Object.fromEntries(err.issues.map((i) => [i.path.join('.') || 'form', i.message]));
    const first = err.issues[0];
    return res.status(400).json({ message: `${first.path.join('.') || 'Input'}: ${first.message}`, fields });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
  if (err?.code === 11000) return res.status(409).json({ message: 'A record with these details already exists' });
  if (err instanceof mongoose.Error.ValidationError) return res.status(400).json({ message: err.message });
  if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'Request is too large' });
  if (err?.name === 'MulterError') return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File must be 5 MB or smaller' : 'Upload failed' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON' });
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on our side' });
}
