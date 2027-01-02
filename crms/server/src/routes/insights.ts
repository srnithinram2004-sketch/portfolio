import { Router } from 'express';
import { z } from 'zod';
import { Announcement, Application, AuditLog, Company, Drive, Interview, Notification, Offer, Student, User } from '../models.js';
import { allow, isStaff, STAFF } from '../lib/auth.js';
import { fail, listQuery, notFound, paginate, param } from '../lib/http.js';
import { audit, notify } from '../lib/services.js';

/* ---------- notifications ---------- */
export const notifications = Router();

notifications.get('/', async (req, res) => {
  const query = listQuery.parse(req.query);
  const all = await Notification.find({ user: req.user._id }).sort('-createdAt').limit(300).lean();
  const rows = req.query.unread === 'true' ? all.filter((n) => !n.read) : all;
  res.json({ ...paginate(rows, query, ['title', 'body'], ['createdAt']), unread: all.filter((n) => !n.read).length });
});
notifications.patch('/read-all', async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
});
notifications.patch('/:id/read', async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: param(req), user: req.user._id }, { read: true }, { returnDocument: 'after' });
  if (!n) throw notFound('Notification');
  res.json(n);
});
notifications.delete('/:id', async (req, res) => {
  const n = await Notification.findOneAndDelete({ _id: param(req), user: req.user._id });
  if (!n) throw notFound('Notification');
  res.json({ ok: true });
});

/* ---------- announcements ---------- */
export const announcements = Router();
const announcement = z.object({
  title: z.string().trim().min(3).max(140), body: z.string().trim().min(3).max(3000),
  audience: z.enum(['all', 'student', 'recruiter', 'officer']), pinned: z.boolean().default(false),
});
const visibleTo = (role: string): Record<string, unknown> => (isStaff({ role } as any) ? {} : { audience: { $in: ['all', role] } });

announcements.get('/', async (req, res) => {
  const rows = await Announcement.find(visibleTo(req.user.role)).sort({ pinned: -1, createdAt: -1 }).lean();
  res.json(paginate(rows, listQuery.parse(req.query), ['title', 'body', 'authorName'], ['title', 'createdAt']));
});
announcements.post('/', allow(...STAFF), async (req, res) => {
  const data = announcement.parse(req.body);
  const a = await Announcement.create({ ...data, authorName: req.user.name });
  const users = await User.find({ active: true, _id: { $ne: req.user._id }, ...(data.audience !== 'all' && { role: data.audience }) }).select('_id');
  await notify(users.map((u) => u._id), 'New announcement', data.title, '/announcements');
  await audit(req, 'create', 'announcement', data.title);
  res.status(201).json(a);
});
announcements.put('/:id', allow(...STAFF), async (req, res) => {
  const a = await Announcement.findByIdAndUpdate(param(req), announcement.parse(req.body), { returnDocument: 'after' });
  if (!a) throw notFound('Announcement');
  await audit(req, 'update', 'announcement', a.title);
  res.json(a);
});
announcements.delete('/:id', allow(...STAFF), async (req, res) => {
  const a = await Announcement.findByIdAndDelete(param(req));
  if (!a) throw notFound('Announcement');
  await audit(req, 'delete', 'announcement', a.title);
  res.json({ ok: true });
});

/* ---------- analytics ---------- */
const median = (list: number[]) => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round1 = (n: number) => Math.round(n * 10) / 10;
const STAGES = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'selected', 'offered', 'accepted', 'declined', 'rejected', 'withdrawn'];

const breakdown = (apps: { status: string }[]) => STAGES.map((status) => ({ status, count: apps.filter((a) => a.status === status).length })).filter((x) => x.count);

function monthly(apps: { createdAt?: Date }[], offers: { createdAt?: Date }[]) {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const inMonth = (x: { createdAt?: Date }) => x.createdAt && x.createdAt.getMonth() === d.getMonth() && x.createdAt.getFullYear() === d.getFullYear();
    return { month: d.toLocaleString('en', { month: 'short' }), applications: apps.filter(inMonth).length, offers: offers.filter(inMonth).length };
  });
}

async function campus() {
  const [students, offers, apps, companies] = await Promise.all([
    Student.find().lean(), Offer.find().populate<{ company: any }>('company', 'name').lean(), Application.find().select('status createdAt').lean(), Company.find().select('name status').lean(),
  ]);
  const placements = offers.filter((o) => o.confirmed && o.status === 'accepted');
  const ctcs = placements.map((o) => o.ctc);
  const departments = [...new Set(students.map((s) => s.department))].sort().map((department) => {
    const list = students.filter((s) => s.department === department);
    const placed = list.filter((s) => s.placed).length;
    return { department, total: list.length, placed, rate: round1((placed / list.length) * 100) };
  });
  const byCompany = Object.entries(placements.reduce<Record<string, number>>((acc, o) => { const n = o.company?.name ?? '—'; acc[n] = (acc[n] ?? 0) + 1; return acc; }, {}))
    .map(([company, hires]) => ({ company, hires })).sort((a, b) => b.hires - a.hires).slice(0, 8);
  const bands = [['< 5', 0, 5], ['5–10', 5, 10], ['10–15', 10, 15], ['15–25', 15, 25], ['25+', 25, Infinity]] as const;
  const placed = students.filter((s) => s.placed).length;
  return {
    summary: {
      students: students.length, placed, placementRate: students.length ? round1((placed / students.length) * 100) : 0,
      companies: companies.filter((c) => c.status === 'approved').length, pendingCompanies: companies.filter((c) => c.status === 'pending').length,
      applications: apps.length, offers: offers.filter((o) => o.status !== 'revoked').length,
      highestCtc: ctcs.length ? Math.max(...ctcs) : 0, averageCtc: ctcs.length ? round1(ctcs.reduce((a, b) => a + b, 0) / ctcs.length) : 0, medianCtc: round1(median(ctcs)),
    },
    departments, byCompany,
    ctcBands: bands.map(([band, min, max]) => ({ band, count: ctcs.filter((c) => c >= min && c < max).length })),
    statusBreakdown: breakdown(apps),
    trend: monthly(apps, offers),
  };
}

export const dashboard = Router();

dashboard.get('/', async (req, res) => {
  const u = req.user;
  const now = new Date();
  const driveFilter: any = { status: 'open', driveDate: { $gte: now } };
  if (u.role === 'recruiter') driveFilter.company = u.company;
  const [upcoming, news, notes] = await Promise.all([
    Drive.find(driveFilter).populate('company', 'name').sort('driveDate').limit(5).lean(),
    Announcement.find(visibleTo(u.role)).sort({ pinned: -1, createdAt: -1 }).limit(3).lean(),
    Notification.find({ user: u._id }).sort('-createdAt').limit(5).lean(),
  ]);
  const common = { upcomingDrives: upcoming, announcements: news, notifications: notes };

  if (isStaff(u)) {
    const [data, logs, pendingDrives, unverified, users] = await Promise.all([
      campus(), AuditLog.find({ action: { $ne: 'login' } }).sort('-createdAt').limit(8).lean(),
      Drive.countDocuments({ status: 'pending' }), Student.countDocuments({ verified: false }), User.countDocuments(),
    ]);
    const activity = logs.map((l: any) => ({ id: l._id, text: `${l.actorName} · ${l.action.replace(':', ' → ')} ${l.entity}`, detail: l.details, at: l.createdAt }));
    return res.json({ ...common, ...data, activity, pending: { drives: pendingDrives, students: unverified, companies: data.summary.pendingCompanies }, users });
  }

  const filter = u.role === 'student' ? { student: u._id } : { company: u.company };
  const [apps, offers, interviews] = await Promise.all([
    Application.find(filter).populate<{ drive: any }>('drive', 'title').populate<{ student: any }>('student', 'name').sort('-updatedAt').lean(),
    Offer.find(filter).lean(),
    Interview.find({ ...filter, result: 'pending', scheduledAt: { $gte: now } }).populate('drive', 'title').populate('student', 'name').sort('scheduledAt').limit(5).lean(),
  ]);
  const activity = apps.slice(0, 8).map((a: any) => ({
    id: a._id, text: u.role === 'student' ? `${a.drive?.title}: ${a.status}` : `${a.student?.name} · ${a.status}`,
    detail: u.role === 'student' ? a.history.at(-1)?.note ?? '' : a.drive?.title, at: a.updatedAt, link: `/applications/${a._id}`,
  }));
  const base = { ...common, activity, interviews, statusBreakdown: breakdown(apps), trend: monthly(apps, offers) };

  if (u.role === 'student') {
    const profile = await Student.findOne({ user: u._id }).lean();
    const filled = [profile?.cgpa, profile?.phone, profile?.about, profile?.skills.length, profile?.resumes.length, profile?.tenth, profile?.twelfth, profile?.linkedin || profile?.github];
    return res.json({
      ...base,
      profile: { cgpa: profile?.cgpa ?? 0, backlogs: profile?.backlogs ?? 0, verified: profile?.verified, placed: profile?.placed, resumes: profile?.resumes.length ?? 0, completion: Math.round((filled.filter(Boolean).length / filled.length) * 100) },
      summary: { applications: apps.filter((a) => a.status !== 'withdrawn').length, interviews: interviews.length, offers: offers.filter((o) => o.status !== 'revoked').length, openDrives: await Drive.countDocuments({ status: 'open', deadline: { $gt: now } }) },
    });
  }
  const company = await Company.findById(u.company).lean();
  res.json({
    ...base, company,
    summary: {
      openDrives: await Drive.countDocuments({ company: u.company, status: 'open' }),
      applicants: apps.filter((a) => a.status !== 'withdrawn').length,
      shortlisted: apps.filter((a) => ['shortlisted', 'aptitude', 'technical', 'hr', 'selected'].includes(a.status)).length,
      hires: offers.filter((o) => o.status === 'accepted').length,
    },
  });
});

export const reports = Router();
reports.use(allow(...STAFF));
reports.get('/', async (_req, res) => res.json(await campus()));

// Quote every cell and neutralise spreadsheet formulas.
const cell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};

reports.get('/export/:type', async (req, res) => {
  const type = req.params.type;
  let head: string[], rows: unknown[][];
  const profiles = await Student.find().populate<{ user: any }>('user', 'name email').lean();
  if (type === 'students') {
    head = ['Roll No', 'Name', 'Email', 'Department', 'Batch', 'CGPA', 'Backlogs', 'Verified', 'Placed'];
    rows = profiles.map((s) => [s.rollNo, s.user?.name, s.user?.email, s.department, s.batch, s.cgpa, s.backlogs, s.verified ? 'Yes' : 'No', s.placed ? 'Yes' : 'No']);
  } else if (type === 'placements') {
    const offers = await Offer.find({ confirmed: true, status: 'accepted' }).populate<{ company: any }>('company', 'name').lean();
    const byUser = new Map(profiles.map((p) => [String(p.user?._id), p]));
    head = ['Roll No', 'Name', 'Department', 'Company', 'Role', 'CTC (LPA)', 'Joining date'];
    rows = offers.map((o) => { const p = byUser.get(String(o.student)); return [p?.rollNo, p?.user?.name, p?.department, o.company?.name, o.role, o.ctc, o.joiningDate.toISOString().slice(0, 10)]; });
  } else return fail(404, 'Unknown report');
  await audit(req, 'export', 'report', type);
  res.attachment(`${type}-report.csv`).type('text/csv').send([head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'));
});
