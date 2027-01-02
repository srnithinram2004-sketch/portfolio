import { Router } from 'express';
import { z } from 'zod';
import { AuditLog, Company, ROLES, Student, User } from '../models.js';
import { allow } from '../lib/auth.js';
import { fail, listQuery, notFound, oid, paginate, param } from '../lib/http.js';
import { audit, getSettings } from '../lib/services.js';
import { email, hash, password } from './auth.js';
import { removeStudent } from './students.js';

export const admin = Router();
admin.use(allow('admin'));

admin.get('/users', async (req, res) => {
  const f = z.object({ role: z.enum(ROLES).optional(), active: z.enum(['true', 'false']).optional() }).parse(req.query);
  const rows = await User.find({ ...(f.role && { role: f.role }), ...(f.active && { active: f.active === 'true' }) })
    .populate<{ company: any }>('company', 'name').sort('-createdAt').lean();
  res.json(paginate(rows.map((u) => ({ ...u, companyName: u.company?.name, company: u.company?._id })), listQuery.parse(req.query), ['name', 'email', 'role', 'companyName'], ['name', 'email', 'role', 'lastLogin', 'createdAt']));
});

// Students are created from the Students screen because they need academic records.
admin.post('/users', async (req, res) => {
  const d = z.object({ name: z.string().trim().min(2).max(80), email, password, role: z.enum(['admin', 'officer', 'recruiter']), company: z.union([oid, z.literal('')]).optional() }).parse(req.body);
  if (d.role === 'recruiter' && !(d.company && await Company.exists({ _id: d.company }))) fail(400, 'Choose the recruiter’s company');
  const user = await User.create({ name: d.name, email: d.email, role: d.role, passwordHash: await hash(d.password), company: d.role === 'recruiter' ? d.company : undefined });
  await audit(req, 'create', 'user', `${d.email} (${d.role})`);
  res.status(201).json({ id: user._id });
});

admin.put('/users/:id', async (req, res) => {
  const d = z.object({ name: z.string().trim().min(2).max(80), email, active: z.boolean(), password: z.union([password, z.literal('')]).optional() }).parse(req.body);
  const user = await User.findById(param(req));
  if (!user) throw notFound('User');
  if (String(user._id) === String(req.user._id) && !d.active) fail(409, 'You cannot deactivate your own account');
  const revoke = !!d.password || (user.active && !d.active);
  user.set({ name: d.name, email: d.email, active: d.active });
  if (d.password) user.passwordHash = await hash(d.password);
  // Changing your own password here keeps you signed in; other people are signed out.
  if (revoke && String(user._id) !== String(req.user._id)) user.tokenVersion += 1;
  await user.save();
  await audit(req, 'update', 'user', d.email);
  res.json({ ok: true });
});

admin.delete('/users/:id', async (req, res) => {
  const user = await User.findById(param(req));
  if (!user) throw notFound('User');
  if (String(user._id) === String(req.user._id)) fail(409, 'You cannot delete your own account');
  if (user.role === 'student' && await Student.exists({ user: user._id })) await removeStudent(user._id);
  else await user.deleteOne();
  await audit(req, 'delete', 'user', user.email);
  res.json({ ok: true });
});

admin.get('/settings', async (_req, res) => res.json(await getSettings()));
admin.put('/settings', async (req, res) => {
  const data = z.object({
    collegeName: z.string().trim().min(3).max(120),
    departments: z.array(z.string().trim().min(2).max(20)).min(1, 'Keep at least one department').max(30),
    studentRegistration: z.boolean(), recruiterRegistration: z.boolean(), onePlacementPolicy: z.boolean(), requireVerifiedProfile: z.boolean(),
  }).parse(req.body);
  const inUse = await Student.distinct('department');
  const removed = inUse.filter((d) => !data.departments.includes(d));
  if (removed.length) fail(409, `Students still belong to: ${removed.join(', ')}`);
  const settings = await getSettings();
  settings.set({ ...data, departments: [...new Set(data.departments)] });
  await settings.save();
  await audit(req, 'update', 'settings');
  res.json(settings);
});

admin.get('/audit', async (req, res) => {
  const f = z.object({ entity: z.string().max(30).optional() }).parse(req.query);
  const rows = await AuditLog.find(f.entity ? { entity: f.entity } : {}).sort('-createdAt').limit(2000).lean();
  res.json(paginate(rows, listQuery.parse(req.query), ['actorName', 'action', 'entity', 'details'], ['actorName', 'action', 'entity', 'createdAt']));
});
