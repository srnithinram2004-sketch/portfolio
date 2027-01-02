import { Router } from 'express';
import { z } from 'zod';
import { Application, Drive, Interview, Offer, ROUNDS, Student, User, type AppStatus } from '../models.js';
import { allow, isStaff, STAFF } from '../lib/auth.js';
import { fail, listQuery, notFound, oid, paginate, param } from '../lib/http.js';
import { checkEligibility } from '../lib/eligibility.js';
import { audit, getSettings, notify, notifyRole } from '../lib/services.js';
import { studentContext } from './drives.js';

const HIRING = [...STAFF, 'recruiter'] as const;
const IN_PROCESS: AppStatus[] = ['shortlisted', 'aptitude', 'technical', 'hr'];

/** Restricts any pipeline collection to what the signed-in role may see. */
const scope = (u: Express.Request['user']) =>
  u.role === 'student' ? { student: u._id } : u.role === 'recruiter' ? { company: u.company } : {};

async function scoped(model: any, req: any, name: string): Promise<any> {
  const doc = await model.findOne({ _id: param(req), ...scope(req.user) });
  if (!doc) throw notFound(name);
  return doc;
}

async function move(app: any, status: AppStatus, by: string, note = '') {
  app.status = status;
  app.history.push({ status, by, note, at: new Date() });
  await app.save();
}

const joined = (q: any) => q.populate('student', 'name email').populate('drive', 'title ctc type').populate('company', 'name');

async function rows(docs: any[]) {
  const profiles = await Student.find({ user: { $in: docs.map((d) => d.student?._id) } }).select('user rollNo department cgpa backlogs skills').lean();
  const byUser = new Map(profiles.map((p) => [String(p.user), p]));
  return docs.map((d) => {
    const o = d.toObject();
    const p = byUser.get(String(o.student?._id));
    return {
      ...o, studentName: o.student?.name, studentEmail: o.student?.email, rollNo: p?.rollNo, department: p?.department,
      cgpa: p?.cgpa, backlogs: p?.backlogs, skills: p?.skills, driveTitle: o.drive?.title, companyName: o.company?.name,
    };
  });
}

const filters = z.object({ status: z.string().max(20).optional(), drive: oid.optional(), round: z.enum(ROUNDS).optional() });
const searchable = ['studentName', 'rollNo', 'driveTitle', 'companyName', 'department'];

async function list(model: any, req: any, extra: object, sortable: string[]) {
  const query = listQuery.parse(req.query);
  const data = await rows(await joined(model.find({ ...scope(req.user), ...extra })).sort('-createdAt'));
  return paginate(data, query, searchable, ['studentName', 'driveTitle', 'companyName', 'createdAt', ...sortable]);
}

/* ---------- applications ---------- */
export const applications = Router();

applications.get('/', async (req, res) => {
  const f = filters.parse(req.query);
  res.json(await list(Application, req, { ...(f.status && { status: f.status }), ...(f.drive && { drive: f.drive }) }, ['cgpa', 'status']));
});

applications.post('/', allow('student'), async (req, res) => {
  const data = z.object({ drive: oid, resumeId: oid.optional() }).parse(req.body);
  const drive = await Drive.findById(data.drive);
  if (!drive) throw notFound('Drive');
  if (drive.status !== 'open' || drive.deadline <= new Date()) fail(409, 'Applications for this drive are closed');
  const { profile, facts, settings } = await studentContext(req.user._id);
  const result = checkEligibility(facts, drive, settings);
  if (!result.eligible) fail(403, `Not eligible: ${result.checks.filter((c) => !c.ok).map((c) => c.label).join(', ')}`);
  const resume = data.resumeId ? profile.resumes.id(data.resumeId) : profile.resumes.find((r) => r.isPrimary);
  if (!resume) fail(400, 'Upload a resume before applying');

  let app = await Application.findOne({ drive: drive._id, student: req.user._id });
  if (app && app.status !== 'withdrawn') fail(409, 'You have already applied to this drive');
  if (app) { app.resumeId = resume!._id; await move(app, 'applied', req.user.name, 'Re-applied'); }
  else app = await Application.create({
    drive: drive._id, company: drive.company, student: req.user._id, resumeId: resume!._id,
    history: [{ status: 'applied', by: req.user.name }],
  });
  await audit(req, 'apply', 'application', drive.title);
  const reps = await User.find({ company: drive.company, active: true }).select('_id');
  await notify(reps.map((u) => u._id), 'New applicant', `${req.user.name} applied for ${drive.title}`, `/applications/${app!._id}`);
  res.status(201).json(app);
});

applications.get('/:id', async (req, res) => {
  const app = await scoped(Application, req, 'Application');
  const [row] = await rows([await joined(Application.findById(app._id))]);
  const [interviews, offer] = await Promise.all([Interview.find({ application: app._id }).sort('scheduledAt'), Offer.findOne({ application: app._id })]);
  res.json({ ...row, interviews, offer });
});

const decisions: Record<string, AppStatus[]> = {
  shortlisted: ['applied'],
  selected: IN_PROCESS,
  rejected: ['applied', ...IN_PROCESS, 'selected'],
};

applications.patch('/status', allow(...HIRING), async (req, res) => {
  const data = z.object({ ids: z.array(oid).min(1).max(200), status: z.enum(['shortlisted', 'selected', 'rejected']), note: z.string().max(500).default('') }).parse(req.body);
  const apps = await Application.find({ _id: { $in: data.ids }, ...scope(req.user) }).populate<{ drive: any }>('drive', 'title');
  let updated = 0;
  for (const app of apps) {
    if (!decisions[data.status].includes(app.status as AppStatus)) continue;
    await move(app, data.status, req.user.name, data.note);
    if (data.status !== 'shortlisted') await Interview.deleteMany({ application: app._id, result: 'pending' });
    await notify([app.student], `Application ${data.status}`, app.drive.title, `/applications/${app._id}`);
    updated++;
  }
  if (!updated) fail(409, `None of the selected applications can be marked ${data.status}`);
  await audit(req, `status:${data.status}`, 'application', `${updated} application(s)`);
  res.json({ updated, skipped: data.ids.length - updated });
});

applications.patch('/:id/withdraw', allow('student'), async (req, res) => {
  const app = await scoped(Application, req, 'Application');
  if (!['applied', ...IN_PROCESS, 'selected'].includes(app.status)) fail(409, 'This application can no longer be withdrawn');
  await Interview.deleteMany({ application: app._id });
  await move(app, 'withdrawn', req.user.name);
  await audit(req, 'withdraw', 'application');
  res.json(app);
});

/* ---------- interviews ---------- */
export const interviews = Router();

const schedule = z.object({
  scheduledAt: z.coerce.date().refine((d) => d > new Date(), 'Choose a time in the future'),
  mode: z.enum(['Online', 'On campus']),
  venue: z.string().trim().min(2, 'Add a venue or meeting link').max(200),
});

interviews.get('/', async (req, res) => {
  const f = filters.extend({ result: z.enum(['pending', 'pass', 'fail']).optional() }).parse(req.query);
  res.json(await list(Interview, req, { ...(f.round && { round: f.round }), ...(f.result && { result: f.result }), ...(f.drive && { drive: f.drive }) }, ['scheduledAt', 'round']));
});

interviews.post('/', allow(...HIRING), async (req, res) => {
  const data = schedule.extend({ application: oid, round: z.enum(ROUNDS) }).parse(req.body);
  const app = await Application.findOne({ _id: data.application, ...scope(req.user) }).populate<{ drive: any }>('drive', 'title');
  if (!app) throw notFound('Application');
  if (!IN_PROCESS.includes(app.status as AppStatus)) fail(409, 'Shortlist the candidate before scheduling interviews');
  const existing = await Interview.find({ application: app._id });
  if (existing.some((i) => i.result === 'pending')) fail(409, 'Record the result of the scheduled round first');
  const lastPassed = Math.max(-1, ...existing.filter((i) => i.result === 'pass').map((i) => ROUNDS.indexOf(i.round)));
  if (ROUNDS.indexOf(data.round) <= lastPassed) fail(409, 'The candidate has already cleared this stage');
  const interview = await Interview.create({ ...data, drive: app.drive._id, company: app.company, student: app.student });
  await move(app, data.round, req.user.name, `${data.round} round scheduled`);
  await notify([app.student], `${data.round === 'hr' ? 'HR' : data.round} round scheduled`, `${app.drive.title} · ${data.scheduledAt.toLocaleString('en-IN')}`, `/applications/${app._id}`);
  await audit(req, 'schedule', 'interview', `${data.round} · ${app.drive.title}`);
  res.status(201).json(interview);
});

interviews.put('/:id', allow(...HIRING), async (req, res) => {
  const interview = await scoped(Interview, req, 'Interview');
  if (interview.result !== 'pending') fail(409, 'Completed interviews cannot be rescheduled');
  interview.set(schedule.parse(req.body));
  await interview.save();
  await notify([interview.student], 'Interview rescheduled', interview.scheduledAt.toLocaleString('en-IN'), `/applications/${interview.application}`);
  await audit(req, 'reschedule', 'interview', interview.round);
  res.json(interview);
});

interviews.patch('/:id/result', allow(...HIRING), async (req, res) => {
  const data = z.object({ result: z.enum(['pass', 'fail']), score: z.coerce.number().min(0).max(100).optional(), feedback: z.string().trim().max(1000).default('') }).parse(req.body);
  const interview = await scoped(Interview, req, 'Interview');
  if (interview.result !== 'pending') fail(409, 'A result has already been recorded');
  interview.set(data);
  await interview.save();
  const app = (await Application.findById(interview.application))!;
  const next: AppStatus = data.result === 'fail' ? 'rejected' : interview.round === 'hr' ? 'selected' : interview.round;
  await move(app, next, req.user.name, `${interview.round} round: ${data.result}`);
  await notify([app.student], `${interview.round} round result`, data.result === 'pass' ? 'You cleared this round.' : 'You did not clear this round.', `/applications/${app._id}`);
  await audit(req, `result:${data.result}`, 'interview', interview.round);
  res.json(interview);
});

interviews.delete('/:id', allow(...HIRING), async (req, res) => {
  const interview = await scoped(Interview, req, 'Interview');
  if (interview.result !== 'pending') fail(409, 'Completed interviews cannot be cancelled');
  await interview.deleteOne();
  const app = (await Application.findById(interview.application))!;
  const passed = (await Interview.find({ application: app._id, result: 'pass' })).map((i) => ROUNDS.indexOf(i.round));
  await move(app, passed.length ? ROUNDS[Math.max(...passed)] : 'shortlisted', req.user.name, `${interview.round} round cancelled`);
  await notify([app.student], 'Interview cancelled', `${interview.round} round`, `/applications/${app._id}`);
  await audit(req, 'cancel', 'interview', interview.round);
  res.json({ ok: true });
});

/* ---------- offers ---------- */
export const offers = Router();

offers.get('/', async (req, res) => {
  const f = z.object({ status: z.enum(['offered', 'accepted', 'declined', 'revoked']).optional(), confirmed: z.enum(['true', 'false']).optional() }).parse(req.query);
  res.json(await list(Offer, req, { ...(f.status && { status: f.status }), ...(f.confirmed && { confirmed: f.confirmed === 'true' }) }, ['ctc', 'joiningDate', 'status']));
});

offers.post('/', allow(...HIRING), async (req, res) => {
  const data = z.object({
    application: oid, role: z.string().trim().min(2).max(120), ctc: z.coerce.number().positive().max(1000),
    joiningDate: z.coerce.date(), respondBy: z.coerce.date().refine((d) => d > new Date(), 'Response date must be in the future'),
  }).refine((d) => d.joiningDate >= d.respondBy, { message: 'Joining date must be after the response date', path: ['joiningDate'] }).parse(req.body);
  const app = await Application.findOne({ _id: data.application, ...scope(req.user) });
  if (!app) throw notFound('Application');
  if (app.status !== 'selected') fail(409, 'Offers can only be made to selected candidates');
  await Offer.deleteOne({ application: app._id, status: 'revoked' });
  const offer = await Offer.create({ ...data, drive: app.drive, company: app.company, student: app.student });
  await move(app, 'offered', req.user.name, `${data.role} at ${data.ctc} LPA`);
  await notify([app.student], 'You have an offer', `${data.role} · ${data.ctc} LPA`, '/offers');
  await audit(req, 'create', 'offer', data.role);
  res.status(201).json(offer);
});

offers.patch('/:id/respond', allow('student'), async (req, res) => {
  const { decision } = z.object({ decision: z.enum(['accepted', 'declined']) }).parse(req.body);
  const offer = await scoped(Offer, req, 'Offer');
  if (offer.status !== 'offered') fail(409, 'This offer is no longer open');
  if (offer.respondBy < new Date()) fail(409, 'The response deadline has passed');
  if (decision === 'accepted' && (await getSettings()).onePlacementPolicy && await Offer.exists({ student: req.user._id, status: 'accepted' })) {
    fail(409, 'You have already accepted another offer');
  }
  offer.status = decision;
  await offer.save();
  const app = (await Application.findById(offer.application))!;
  await move(app, decision, req.user.name);
  const reps = await User.find({ company: offer.company, active: true }).select('_id');
  await notify(reps.map((u) => u._id), `Offer ${decision}`, `${req.user.name} · ${offer.role}`, '/offers');
  await notifyRole(['admin', 'officer'], `Offer ${decision}`, `${req.user.name} · ${offer.role}`, '/offers');
  await audit(req, decision, 'offer', offer.role);
  res.json(offer);
});

async function syncPlaced(userId: any) {
  await Student.updateOne({ user: userId }, { placed: !!(await Offer.exists({ student: userId, confirmed: true, status: 'accepted' })) });
}

offers.patch('/:id/confirm', allow(...STAFF), async (req, res) => {
  const offer = await scoped(Offer, req, 'Offer');
  if (offer.status !== 'accepted' || offer.confirmed) fail(409, 'Only accepted, unconfirmed offers can be confirmed');
  offer.confirmed = true;
  offer.confirmedAt = new Date();
  await offer.save();
  await syncPlaced(offer.student);
  await notify([offer.student], 'Placement confirmed', offer.role, '/offers');
  await audit(req, 'confirm', 'placement', offer.role);
  res.json(offer);
});

offers.patch('/:id/revoke', allow(...HIRING), async (req, res) => {
  const offer = await scoped(Offer, req, 'Offer');
  if (!['offered', 'accepted'].includes(offer.status)) fail(409, 'This offer cannot be revoked');
  if (offer.confirmed && !isStaff(req.user)) fail(403, 'Only the placement office can revoke a confirmed placement');
  offer.status = 'revoked';
  offer.confirmed = false;
  await offer.save();
  const app = (await Application.findById(offer.application))!;
  await move(app, 'selected', req.user.name, 'Offer revoked');
  await syncPlaced(offer.student);
  await notify([offer.student], 'Offer revoked', offer.role, '/offers');
  await audit(req, 'revoke', 'offer', offer.role);
  res.json(offer);
});

