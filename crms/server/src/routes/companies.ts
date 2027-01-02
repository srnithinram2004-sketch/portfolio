import { Router } from 'express';
import { z } from 'zod';
import { Company, Drive, User } from '../models.js';
import { allow, isStaff, STAFF } from '../lib/auth.js';
import { fail, listQuery, notFound, paginate, param } from '../lib/http.js';
import { audit, notify } from '../lib/services.js';

const body = z.object({
  name: z.string().trim().min(2).max(100),
  industry: z.string().trim().min(2).max(60),
  website: z.union([z.literal(''), z.string().trim().url('Enter a full URL, including https://').regex(/^https?:\/\//i, 'Use an http(s) address')]).default(''),
  location: z.string().trim().max(100).default(''),
  description: z.string().trim().max(2000).default(''),
  contactName: z.string().trim().max(80).default(''),
  contactEmail: z.union([z.literal(''), z.string().trim().email()]).default(''),
});

export const companies = Router();

companies.get('/', async (req, res) => {
  const query = listQuery.parse(req.query);
  const f = z.object({ status: z.enum(['pending', 'approved', 'rejected']).optional(), industry: z.string().optional() }).parse(req.query);
  const filter: Record<string, unknown> = {};
  if (isStaff(req.user)) { if (f.status) filter.status = f.status; }
  else if (req.user.role === 'recruiter') filter._id = req.user.company;
  else filter.status = 'approved';
  if (f.industry) filter.industry = f.industry;
  const [list, drives] = await Promise.all([Company.find(filter).sort('-createdAt').lean(), Drive.find().select('company status').lean()]);
  const rows = list.map((c) => ({ ...c, drives: drives.filter((d) => String(d.company) === String(c._id)).length }));
  res.json(paginate(rows, query, ['name', 'industry', 'location'], ['name', 'industry', 'drives', 'createdAt']));
});

companies.get('/:id', async (req, res) => {
  const id = param(req);
  if (req.user.role === 'recruiter' && String(req.user.company) !== id) fail(403, 'You can only view your own company');
  const c = await Company.findById(id);
  if (!c || (req.user.role === 'student' && c.status !== 'approved')) throw notFound('Company');
  res.json(c);
});

companies.post('/', allow(...STAFF), async (req, res) => {
  const c = await Company.create({ ...body.parse(req.body), status: 'approved' });
  await audit(req, 'create', 'company', c.name);
  res.status(201).json(c);
});

companies.put('/:id', allow(...STAFF, 'recruiter'), async (req, res) => {
  const id = param(req);
  if (req.user.role === 'recruiter' && String(req.user.company) !== id) fail(403, 'You can only edit your own company');
  const c = await Company.findById(id);
  if (!c) throw notFound('Company');
  const data = body.parse(req.body);
  // The legal name is fixed for recruiters once the placement office has approved it.
  if (req.user.role === 'recruiter' && c.status === 'approved' && data.name !== c.name) fail(403, 'Ask the placement office to rename an approved company');
  c.set(data);
  await c.save();
  await audit(req, 'update', 'company', c.name);
  res.json(c);
});

companies.patch('/:id/status', allow(...STAFF), async (req, res) => {
  const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
  const c = await Company.findByIdAndUpdate(param(req), { status }, { returnDocument: 'after' });
  if (!c) throw notFound('Company');
  const reps = await User.find({ company: c._id }).select('_id');
  await notify(reps.map((u) => u._id), `Company ${status}`, `${c.name} was ${status} by the placement office.`, '/company');
  await audit(req, status, 'company', c.name);
  res.json(c);
});

companies.delete('/:id', allow(...STAFF), async (req, res) => {
  const id = param(req);
  if (await Drive.exists({ company: id })) fail(409, 'Delete this company’s drives first');
  const c = await Company.findByIdAndDelete(id);
  if (!c) throw notFound('Company');
  await User.updateMany({ company: id }, { active: false });
  await audit(req, 'delete', 'company', c.name);
  res.json({ ok: true });
});
