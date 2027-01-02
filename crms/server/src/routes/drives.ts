import { Router } from 'express';
import { z } from 'zod';
import { Application, Company, Drive, DRIVE_STATUSES, DRIVE_TYPES, Offer, Student, User } from '../models.js';
import { allow, isStaff, STAFF } from '../lib/auth.js';
import { fail, listQuery, notFound, oid, paginate, param } from '../lib/http.js';
import { checkEligibility } from '../lib/eligibility.js';
import { audit, getSettings, notify, notifyRole } from '../lib/services.js';

const body = z.object({
  company: oid.optional(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(4000).default(''),
  type: z.enum(DRIVE_TYPES),
  location: z.string().trim().max(100).default(''),
  ctc: z.coerce.number().min(0).max(1000),
  openings: z.coerce.number().int().min(1).max(10000),
  minCgpa: z.coerce.number().min(0).max(10),
  maxBacklogs: z.coerce.number().int().min(0).max(50),
  departments: z.array(z.string()).max(30).default([]),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  batch: z.coerce.number().int().min(2000).max(2100),
  deadline: z.coerce.date(),
  driveDate: z.coerce.date(),
}).refine((d) => d.driveDate >= d.deadline, { message: 'Drive date must be on or after the application deadline', path: ['driveDate'] });

/** Profile plus the "already accepted an offer" fact that eligibility depends on. */
export async function studentContext(userId: any) {
  const [profile, accepted, settings] = await Promise.all([
    Student.findOne({ user: userId }), Offer.exists({ student: userId, status: 'accepted' }), getSettings(),
  ]);
  if (!profile) throw notFound('Profile');
  const facts = { ...profile.toObject(), placed: profile.placed || !!accepted };
  return { profile, facts, settings };
}

async function eligibleStudents(drive: any) {
  const [list, settings, accepted] = await Promise.all([
    Student.find().populate('user', 'name email active'), getSettings(), Offer.find({ status: 'accepted' }).select('student').lean(),
  ]);
  const taken = new Set(accepted.map((o) => String(o.student)));
  return list.filter((s: any) => s.user?.active && checkEligibility({ ...s.toObject(), placed: s.placed || taken.has(String(s.user._id)) }, drive, settings).eligible);
}

async function announceOpen(drive: any) {
  const list = await eligibleStudents(drive);
  await notify(list.map((s: any) => s.user._id), 'New drive you qualify for', drive.title, `/drives/${drive._id}`);
}

async function ownDrive(req: any) {
  const drive = await Drive.findById(param(req));
  if (!drive) throw notFound('Drive');
  if (req.user.role === 'recruiter' && String(drive.company) !== String(req.user.company)) fail(403, 'This drive belongs to another company');
  return drive;
}

export const drives = Router();

drives.get('/', async (req, res) => {
  const query = listQuery.parse(req.query);
  const f = z.object({
    status: z.enum(DRIVE_STATUSES).optional(), type: z.enum(DRIVE_TYPES).optional(),
    company: oid.optional(), eligible: z.enum(['true']).optional(),
  }).parse(req.query);
  const filter: any = {};
  if (f.type) filter.type = f.type;
  if (f.company) filter.company = f.company;
  if (f.status) filter.status = f.status;
  if (req.user.role === 'recruiter') filter.company = req.user.company;
  if (req.user.role === 'student') filter.status = f.status && f.status !== 'pending' ? f.status : { $in: ['open', 'closed', 'completed'] };

  const list = await Drive.find(filter).populate('company', 'name industry').sort('-createdAt').lean();
  const apps = await Application.find(req.user.role === 'student' ? { student: req.user._id } : {}).select('drive status').lean();
  let rows: any[] = list.map((d: any) => ({ ...d, companyName: d.company?.name ?? '—', applicants: apps.filter((a) => String(a.drive) === String(d._id) && a.status !== 'withdrawn').length }));
  if (req.user.role === 'student') {
    const { facts, settings } = await studentContext(req.user._id);
    rows = rows.map((d) => ({
      ...d, applicants: undefined,
      applicationStatus: apps.find((a) => String(a.drive) === String(d._id))?.status ?? null,
      eligible: checkEligibility(facts, d, settings).eligible,
    }));
    if (f.eligible) rows = rows.filter((d) => d.eligible && d.status === 'open' && new Date(d.deadline) > new Date());
  }
  res.json(paginate(rows, query, ['title', 'companyName', 'location', 'skills'], ['title', 'companyName', 'ctc', 'deadline', 'driveDate', 'applicants']));
});

drives.get('/:id', async (req, res) => {
  const drive = await ownDrive(req);
  await drive.populate('company');
  const out: any = drive.toObject();
  if (req.user.role === 'student') {
    const application = await Application.findOne({ drive: drive._id, student: req.user._id }).select('status');
    if (drive.status === 'pending' && !application) throw notFound('Drive');
    const { profile, facts, settings } = await studentContext(req.user._id);
    out.eligibility = checkEligibility(facts, drive, settings);
    out.application = application;
    out.resumes = profile.resumes.map((r) => ({ _id: r._id, originalName: r.originalName, isPrimary: r.isPrimary }));
  } else {
    out.applicants = await Application.countDocuments({ drive: drive._id, status: { $ne: 'withdrawn' } });
    if (isStaff(req.user)) out.eligibleCount = (await eligibleStudents(drive)).length;
  }
  res.json(out);
});

drives.get('/:id/eligible', allow(...STAFF), async (req, res) => {
  const drive = await ownDrive(req);
  const rows = (await eligibleStudents(drive)).map((s: any) => ({ _id: s._id, name: s.user.name, rollNo: s.rollNo, department: s.department, cgpa: s.cgpa }));
  res.json(paginate(rows, listQuery.parse(req.query), ['name', 'rollNo', 'department'], ['name', 'cgpa', 'rollNo']));
});

async function checkDepartments(list: string[]) {
  const known = (await getSettings()).departments;
  if (list.some((d) => !known.includes(d))) fail(400, 'Unknown department');
}

drives.post('/', allow(...STAFF, 'recruiter'), async (req, res) => {
  const data = body.parse(req.body);
  await checkDepartments(data.departments);
  const companyId = req.user.role === 'recruiter' ? String(req.user.company) : data.company ?? fail(400, 'Choose a company');
  const company = await Company.findById(companyId);
  if (!company) throw notFound('Company');
  if (company.status === 'rejected') fail(403, 'This company has not been approved for recruitment');
  if (data.deadline <= new Date()) fail(400, 'Application deadline must be in the future');
  // Recruiter postings wait for the placement office; staff postings of approved companies go live.
  const status = isStaff(req.user) && company.status === 'approved' ? 'open' : 'pending';
  const drive = await Drive.create({ ...data, company: company._id, status });
  await audit(req, 'create', 'drive', `${drive.title} · ${company.name}`);
  if (status === 'open') await announceOpen(drive);
  else await notifyRole(['admin', 'officer'], 'Job posting awaiting approval', `${drive.title} · ${company.name}`, `/drives/${drive._id}`);
  res.status(201).json(drive);
});

drives.put('/:id', allow(...STAFF, 'recruiter'), async (req, res) => {
  const drive = await ownDrive(req);
  if (req.user.role === 'recruiter' && drive.status !== 'pending') fail(403, 'Published drives can only be edited by the placement office');
  const data = body.parse(req.body);
  await checkDepartments(data.departments);
  const { company: _ignored, ...rest } = data;
  drive.set(rest);
  await drive.save();
  await audit(req, 'update', 'drive', drive.title);
  res.json(drive);
});

drives.patch('/:id/status', allow(...STAFF, 'recruiter'), async (req, res) => {
  const { status } = z.object({ status: z.enum(['open', 'closed', 'completed']) }).parse(req.body);
  const drive = await ownDrive(req);
  if (req.user.role === 'recruiter' && !(status === 'closed' && drive.status === 'open')) fail(403, 'Only the placement office can do that');
  if (status === 'open') {
    const company = await Company.findById(drive.company);
    if (company?.status !== 'approved') fail(409, 'Approve the company before opening this drive');
    if (drive.deadline <= new Date()) fail(409, 'Move the deadline into the future before opening');
  }
  const was = drive.status;
  drive.status = status;
  await drive.save();
  await audit(req, `status:${status}`, 'drive', drive.title);
  if (status === 'open' && was !== 'open') {
    await announceOpen(drive);
    const reps = await User.find({ company: drive.company }).select('_id');
    await notify(reps.map((u) => u._id), 'Drive published', drive.title, `/drives/${drive._id}`);
  }
  res.json(drive);
});

drives.delete('/:id', allow(...STAFF, 'recruiter'), async (req, res) => {
  const drive = await ownDrive(req);
  if (req.user.role === 'recruiter' && drive.status !== 'pending') fail(403, 'Only unpublished postings can be deleted');
  if (await Application.exists({ drive: drive._id })) fail(409, 'This drive has applications. Close it instead.');
  await drive.deleteOne();
  await audit(req, 'delete', 'drive', drive.title);
  res.json({ ok: true });
});
