import { Router, type RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { Company, Student, User, type UserDoc } from '../models.js';
import { clearSession, requireAuth, setSession } from '../lib/auth.js';
import { fail } from '../lib/http.js';
import { audit, getSettings, notifyRole, sendResetMail } from '../lib/services.js';

export const password = z.string().min(8, 'Use at least 8 characters').max(72)
  .regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
export const email = z.string().trim().toLowerCase().email('Enter a valid email');
export const hash = (p: string) => bcrypt.hash(p, 11);
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export const publicUser = (u: UserDoc) => ({
  id: String(u._id), name: u.name, email: u.email, role: u.role, company: u.company ? String(u.company) : null,
});

const limit = (max: number, perAccount = false) => rateLimit({
  windowMs: 15 * 60_000, limit: max, standardHeaders: true, legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Too many attempts. Try again in a few minutes.' },
  // Keyed by account too, so people behind one campus or proxy address don't lock each other out.
  ...(perAccount && { keyGenerator: (req: { ip?: string; body?: { email?: unknown } }) => `${ipKeyGenerator(req.ip ?? '')}|${String(req.body?.email ?? '').toLowerCase()}` }),
});
const perAddress = limit(300);
const perAccount = limit(15, true);
const limiter: RequestHandler = (req, res, next) => { perAddress(req, res, (err?: unknown) => (err ? next(err) : perAccount(req, res, next))); };

export const auth = Router();

auth.get('/meta', async (_req, res) => {
  const s = await getSettings();
  res.json({
    collegeName: s.collegeName, departments: s.departments,
    studentRegistration: s.studentRegistration, recruiterRegistration: s.recruiterRegistration,
  });
});

const registration = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('student'), name: z.string().trim().min(2).max(80), email, password,
    rollNo: z.string().trim().min(3).max(20), department: z.string(), batch: z.coerce.number().int().min(2000).max(2100),
  }),
  z.object({
    role: z.literal('recruiter'), name: z.string().trim().min(2).max(80), email, password,
    companyName: z.string().trim().min(2).max(100), industry: z.string().trim().min(2).max(60),
  }),
]);

auth.post('/register', limiter, async (req, res) => {
  const data = registration.parse(req.body);
  const settings = await getSettings();
  if (!(data.role === 'student' ? settings.studentRegistration : settings.recruiterRegistration)) fail(403, 'Registration is closed. Contact the placement office.');
  if (await User.exists({ email: data.email })) fail(409, 'An account with this email already exists');

  let company;
  if (data.role === 'student') {
    if (!settings.departments.includes(data.department)) fail(400, 'Unknown department');
    if (await Student.exists({ rollNo: data.rollNo.toUpperCase() })) fail(409, 'This roll number is already registered');
  } else {
    const names = await Company.find().select('name');
    if (names.some((c) => c.name.toLowerCase() === data.companyName.toLowerCase())) fail(409, 'This company is already registered. Ask the placement office to add your account.');
    company = await Company.create({ name: data.companyName, industry: data.industry, contactName: data.name, contactEmail: data.email });
  }
  const user = await User.create({ name: data.name, email: data.email, role: data.role, passwordHash: await hash(data.password), company: company?._id });
  if (data.role === 'student') await Student.create({ user: user._id, rollNo: data.rollNo, department: data.department, batch: data.batch });

  req.user = user as UserDoc;
  await audit(req, 'register', data.role, data.email);
  await notifyRole(['admin', 'officer'], `New ${data.role} registration`, data.name, data.role === 'student' ? '/students' : '/companies');
  setSession(res, req.user);
  res.status(201).json({ user: publicUser(req.user) });
});

auth.post('/login', limiter, async (req, res) => {
  const data = z.object({ email, password: z.string().min(1).max(72) }).parse(req.body);
  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) fail(401, 'Incorrect email or password');
  if (!user!.active) fail(403, 'This account has been deactivated');
  user!.lastLogin = new Date();
  await user!.save();
  req.user = user as UserDoc;
  await audit(req, 'login', 'session');
  setSession(res, req.user);
  res.json({ user: publicUser(req.user) });
});

auth.post('/logout', (_req, res) => { clearSession(res); res.json({ ok: true }); });
auth.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

auth.post('/forgot', limiter, async (req, res) => {
  const { email: address } = z.object({ email }).parse(req.body);
  const user = await User.findOne({ email: address, active: true });
  if (user) {
    const token = randomBytes(32).toString('hex');
    user.resetTokenHash = sha(token);
    user.resetExpires = new Date(Date.now() + 30 * 60_000);
    await user.save();
    await sendResetMail(address, `${config.appUrl}/reset/${token}`).catch((e) => console.error('Mail failed', e.message));
  }
  // Same answer either way, so accounts cannot be discovered.
  res.json({ message: 'If that email is registered, a reset link is on its way.' });
});

auth.post('/reset', limiter, async (req, res) => {
  const data = z.object({ token: z.string().length(64), password }).parse(req.body);
  const user = await User.findOne({ resetTokenHash: sha(data.token) }).select('+resetTokenHash +resetExpires');
  if (!user?.resetExpires || user.resetExpires < new Date()) fail(400, 'This reset link is invalid or has expired');
  user!.passwordHash = await hash(data.password);
  user!.resetTokenHash = undefined;
  user!.resetExpires = undefined;
  user!.tokenVersion += 1;
  await user!.save();
  res.json({ message: 'Password updated. You can sign in now.' });
});

auth.post('/change-password', requireAuth, limiter, async (req, res) => {
  const data = z.object({ current: z.string().min(1), password }).parse(req.body);
  const user = (await User.findById(req.user._id).select('+passwordHash'))!;
  if (!(await bcrypt.compare(data.current, user.passwordHash))) fail(400, 'Current password is incorrect');
  user.passwordHash = await hash(data.password);
  user.tokenVersion += 1;
  await user.save();
  await audit(req, 'change-password', 'account');
  setSession(res, user as UserDoc);
  res.json({ message: 'Password changed' });
});
