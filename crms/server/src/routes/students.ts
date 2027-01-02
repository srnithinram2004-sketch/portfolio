import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../config.js';
import { Application, Interview, Notification, Offer, ResumeFile, Student, User } from '../models.js';
import { allow, isStaff, STAFF } from '../lib/auth.js';
import { fail, listQuery, notFound, paginate, param } from '../lib/http.js';
import { audit, getSettings, notify } from '../lib/services.js';
import { email, hash, password } from './auth.js';

const url = z.union([z.literal(''), z.string().trim().url('Enter a full URL, including https://').max(200).regex(/^https?:\/\//i, 'Use an http(s) address')]);
const personal = {
  phone: z.union([z.literal(''), z.string().trim().regex(/^\+?[\d\s-]{7,15}$/, 'Enter a valid phone number')]),
  about: z.string().trim().max(1000),
  linkedin: url,
  github: url,
  skills: z.array(z.string().trim().min(1).max(40)).max(30),
};
const academic = {
  department: z.string().min(1),
  batch: z.coerce.number().int().min(2000).max(2100),
  cgpa: z.coerce.number().min(0).max(10),
  backlogs: z.coerce.number().int().min(0).max(50),
  tenth: z.coerce.number().min(0).max(100),
  twelfth: z.coerce.number().min(0).max(100),
  semesters: z.array(z.object({ semester: z.coerce.number().int().min(1).max(10), sgpa: z.coerce.number().min(0).max(10) })).max(10),
};
const profileUpdate = z.object({ name: z.string().trim().min(2).max(80), ...personal, ...academic }).partial();
const studentCreate = z.object({
  name: z.string().trim().min(2).max(80), email, password, rollNo: z.string().trim().min(3).max(20),
  department: academic.department, batch: academic.batch, cgpa: academic.cgpa.default(0), backlogs: academic.backlogs.default(0),
});

async function checkDepartment(department?: string) {
  if (department && !(await getSettings()).departments.includes(department)) fail(400, 'Unknown department');
}

export const flatten = (s: any) => {
  const o = s.toObject();
  return { ...o, name: o.user?.name, email: o.user?.email, active: o.user?.active, userId: o.user?._id };
};
const load = (filter: object) => Student.findOne(filter).populate('user', 'name email active');

export async function removeStudent(userId: any) {
  await Promise.all([
    Application.deleteMany({ student: userId }), Interview.deleteMany({ student: userId }), Offer.deleteMany({ student: userId }),
    Notification.deleteMany({ user: userId }), ResumeFile.deleteMany({ student: userId }), Student.deleteOne({ user: userId }), User.deleteOne({ _id: userId }),
  ]);
}

export const students = Router();

students.get('/', allow(...STAFF), async (req, res) => {
  const query = listQuery.parse(req.query);
  const f = z.object({ department: z.string().optional(), placed: z.enum(['true', 'false']).optional(), verified: z.enum(['true', 'false']).optional() }).parse(req.query);
  const filter: Record<string, unknown> = {};
  if (f.department) filter.department = f.department;
  if (f.placed) filter.placed = f.placed === 'true';
  if (f.verified) filter.verified = f.verified === 'true';
  const rows = (await Student.find(filter).populate('user', 'name email active').sort('-createdAt')).map(flatten);
  res.json(paginate(rows, query, ['name', 'email', 'rollNo', 'department', 'skills'], ['name', 'rollNo', 'cgpa', 'backlogs', 'batch', 'department']));
});

students.post('/', allow(...STAFF), async (req, res) => {
  const d = studentCreate.parse(req.body);
  await checkDepartment(d.department);
  if (await User.exists({ email: d.email })) fail(409, 'An account with this email already exists');
  if (await Student.exists({ rollNo: d.rollNo.toUpperCase() })) fail(409, 'This roll number is already registered');
  const user = await User.create({ name: d.name, email: d.email, role: 'student', passwordHash: await hash(d.password) });
  const student = await Student.create({ ...d, user: user._id });
  await audit(req, 'create', 'student', `${d.name} (${d.rollNo})`);
  res.status(201).json(flatten(await load({ _id: student._id })));
});

students.get('/me', allow('student'), async (req, res) => {
  const s = await load({ user: req.user._id });
  if (!s) throw notFound('Profile');
  res.json(flatten(s));
});

async function applyUpdate(student: any, data: z.infer<typeof profileUpdate>) {
  await checkDepartment(data.department);
  const { name, ...rest } = data;
  student.set(rest);
  await student.save();
  if (name) await User.updateOne({ _id: student.user._id }, { name });
}

students.put('/me', allow('student'), async (req, res) => {
  const data = profileUpdate.parse(req.body);
  const s = await load({ user: req.user._id });
  if (!s) throw notFound('Profile');
  if (s.verified) {
    // Verified academic records can only be changed by the placement office.
    const current = s.toObject() as any;
    const norm = (v: any) => JSON.stringify(Array.isArray(v) ? v.map((x) => [x.semester, x.sgpa]) : v);
    for (const key of Object.keys(academic)) {
      const next = (data as any)[key];
      if (next !== undefined && norm(next) !== norm(current[key])) fail(403, 'Verified academic records can only be changed by the placement office');
    }
  }
  await applyUpdate(s, data);
  res.json(flatten(await load({ _id: s._id })));
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxResumeBytes, files: 1 } });

students.post('/me/resumes', allow('student'), upload.single('resume'), async (req, res) => {
  const file = req.file ?? fail(400, 'Choose a PDF file to upload');
  if (file.buffer.subarray(0, 5).toString() !== '%PDF-') fail(400, 'Only PDF files are accepted');
  const s = await Student.findOne({ user: req.user._id });
  if (!s) throw notFound('Profile');
  if (s.resumes.length >= 5) fail(400, 'You can keep up to 5 resumes. Delete one first.');
  const id = new mongoose.Types.ObjectId();
  await ResumeFile.create({ _id: id, student: req.user._id, data: file.buffer });
  s.resumes.push({ _id: id, originalName: file.originalname.slice(-120), size: file.size, isPrimary: s.resumes.length === 0 });
  await s.save();
  res.status(201).json(flatten(await load({ _id: s._id })));
});

students.patch('/me/resumes/:id/primary', allow('student'), async (req, res) => {
  const id = param(req);
  const s = await Student.findOne({ user: req.user._id });
  if (!s?.resumes.id(id)) throw notFound('Resume');
  s.resumes.forEach((r) => { r.isPrimary = String(r._id) === id; });
  await s.save();
  res.json(flatten(await load({ _id: s._id })));
});

students.delete('/me/resumes/:id', allow('student'), async (req, res) => {
  const id = param(req);
  const s = await Student.findOne({ user: req.user._id });
  const resume = s?.resumes.id(id);
  if (!s || !resume) throw notFound('Resume');
  if (await Application.exists({ student: req.user._id, resumeId: id, status: { $nin: ['withdrawn', 'rejected', 'declined'] } })) fail(409, 'This resume is attached to an active application');
  await ResumeFile.deleteOne({ _id: id, student: req.user._id });
  const wasPrimary = resume.isPrimary;
  resume.deleteOne();
  if (wasPrimary && s.resumes[0]) s.resumes[0].isPrimary = true;
  await s.save();
  res.json(flatten(await load({ _id: s._id })));
});

students.get('/:userId/resumes/:id', async (req, res) => {
  const userId = param(req, 'userId');
  const id = param(req);
  const u = req.user;
  const permitted = isStaff(u) || String(u._id) === userId
    || (u.role === 'recruiter' && await Application.exists({ student: userId, company: u.company, resumeId: id, status: { $ne: 'withdrawn' } }));
  if (!permitted) fail(403, 'You do not have access to this resume');
  const resume = (await Student.findOne({ user: userId }))?.resumes.id(id);
  if (!resume) throw notFound('Resume');
  const file = await ResumeFile.findOne({ _id: id, student: userId });
  if (!file) throw notFound('Resume file');
  res.attachment(resume.originalName).type('application/pdf').send(file.data);
});

students.get('/:id', allow(...STAFF), async (req, res) => {
  const s = await load({ _id: param(req) });
  if (!s) throw notFound('Student');
  res.json(flatten(s));
});

students.put('/:id', allow(...STAFF), async (req, res) => {
  const data = profileUpdate.parse(req.body);
  const s = await load({ _id: param(req) });
  if (!s) throw notFound('Student');
  await applyUpdate(s, data);
  await audit(req, 'update', 'student', s.rollNo);
  res.json(flatten(await load({ _id: s._id })));
});

students.patch('/:id/verify', allow(...STAFF), async (req, res) => {
  const { verified } = z.object({ verified: z.boolean() }).parse(req.body);
  const s = await load({ _id: param(req) });
  if (!s) throw notFound('Student');
  s.verified = verified;
  await s.save();
  await notify([(s.user as any)._id], verified ? 'Profile verified' : 'Verification removed', verified ? 'You can now apply to eligible drives.' : 'Contact the placement office.', '/profile');
  await audit(req, verified ? 'verify' : 'unverify', 'student', s.rollNo);
  res.json(flatten(s));
});

students.delete('/:id', allow(...STAFF), async (req, res) => {
  const s = await Student.findById(param(req));
  if (!s) throw notFound('Student');
  await removeStudent(s.user);
  await audit(req, 'delete', 'student', s.rollNo);
  res.json({ ok: true });
});
