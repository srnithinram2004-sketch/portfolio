import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Uses TEST_MONGODB_URI when set; otherwise starts a throwaway MongoDB.
process.env.NODE_ENV = 'test';
process.env.CLIENT_ORIGIN = 'https://portal.example.com';

const mongoose = (await import('mongoose')).default;
const { createApp } = await import('../src/app.js');
const { seed, DEMO_PASSWORD } = await import('../src/seed.js');
const { checkEligibility } = await import('../src/lib/eligibility.js');

let server: Server, base = '', memory: { stop(): Promise<unknown> } | undefined;

before(async () => {
  let uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    const m = await MongoMemoryServer.create();
    memory = m;
    uri = m.getUri();
  }
  await mongoose.connect(uri, { dbName: 'crms_test' });
  await seed();
  server = createApp().listen(0);
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  server?.close();
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
  await memory?.stop();
});

function client() {
  let cookie = '';
  return async (method: string, url: string, body?: unknown, expect = 200) => {
    const form = body instanceof FormData;
    const res = await fetch(base + url, {
      method, headers: { cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    assert.equal(res.status, expect, `${method} ${url} → ${res.status}: ${JSON.stringify(data).slice(0, 300)}`);
    return data as any;
  };
}
async function signIn(email: string, password = DEMO_PASSWORD) {
  const c = client();
  await c('POST', '/auth/login', { email, password });
  return c;
}
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

test('eligibility rules', () => {
  const student = { cgpa: 8, backlogs: 0, department: 'CSE', batch: 2027, skills: ['React '], placed: false, verified: true };
  const drive = { minCgpa: 7, maxBacklogs: 0, departments: ['CSE'], skills: ['react'], batch: 2027 };
  const policy = { onePlacementPolicy: true, requireVerifiedProfile: true };
  assert.equal(checkEligibility(student, drive, policy).eligible, true);
  for (const change of [{ cgpa: 6.9 }, { backlogs: 1 }, { department: 'MECH' }, { batch: 2026 }, { skills: [] }, { placed: true }, { verified: false }]) {
    assert.equal(checkEligibility({ ...student, ...change }, drive, policy).eligible, false, JSON.stringify(change));
  }
});

test('authentication', async () => {
  const anon = client();
  await anon('GET', '/dashboard', undefined, 401);
  await anon('POST', '/auth/login', { email: 'admin@crms.demo', password: 'wrong' }, 401);
  await anon('POST', '/auth/login', { email: { $ne: null }, password: 'x' }, 400);
  await anon('POST', '/auth/register', { role: 'admin', name: 'Eve', email: 'eve@x.com', password: 'Passw0rd!' }, 400);
  await anon('POST', '/auth/forgot', { email: 'nobody@x.com' });
});

test('every role gets its dashboard and list screens', async () => {
  const common = ['/dashboard', '/drives', '/applications', '/interviews', '/offers', '/notifications', '/announcements', '/companies'];
  const extra: Record<string, string[]> = {
    admin: ['/students', '/reports', '/admin/users', '/admin/settings', '/admin/audit', '/reports/export/students', '/reports/export/placements'],
    officer: ['/students', '/reports'], student: ['/students/me'], recruiter: [],
  };
  for (const role of Object.keys(extra)) {
    const c = await signIn(`${role}@crms.demo`);
    for (const url of [...common, ...extra[role]]) await c('GET', url);
  }
});

test('roles are enforced on the server', async () => {
  const student = await signIn('student@crms.demo');
  const recruiter = await signIn('recruiter@crms.demo');
  const officer = await signIn('officer@crms.demo');
  for (const url of ['/students', '/reports', '/admin/users']) {
    await student('GET', url, undefined, 403);
    await recruiter('GET', url, undefined, 403);
  }
  await officer('GET', '/admin/users', undefined, 403);
  await student('POST', '/drives', {}, 403);

  const vertex = await signIn('vertex@crms.demo');
  const nimbusApp = (await recruiter('GET', '/applications?limit=1')).items[0];
  await vertex('GET', `/applications/${nimbusApp._id}`, undefined, 404);
  await vertex('PATCH', '/applications/status', { ids: [nimbusApp._id], status: 'rejected' }, 409);
  await vertex('GET', `/students/${nimbusApp.student._id}/resumes/${nimbusApp.resumeId}`, undefined, 403);
  await recruiter('GET', `/students/${nimbusApp.student._id}/resumes/${nimbusApp.resumeId}`);
});

test('recruitment from posting to confirmed placement', async () => {
  const anon = client();
  await anon('POST', '/auth/register', { role: 'student', name: 'Test Student', email: 'new@crms.demo', password: 'Passw0rd1', rollNo: 'T001', department: 'CSE', batch: 2031 }, 201);
  const student = anon, officer = await signIn('officer@crms.demo'), recruiter = await signIn('recruiter@crms.demo');

  const posting = {
    title: 'Platform Engineer', type: 'Full-time', ctc: 20, openings: 2, minCgpa: 7, maxBacklogs: 0,
    departments: ['CSE'], skills: ['Go'], batch: 2031, deadline: inDays(5), driveDate: inDays(9),
  };
  await recruiter('POST', '/drives', { ...posting, driveDate: inDays(1) }, 400);
  const drive = await recruiter('POST', '/drives', posting, 201);
  assert.equal(drive.status, 'pending');
  await student('GET', `/drives/${drive._id}`, undefined, 404);
  await recruiter('PATCH', `/drives/${drive._id}/status`, { status: 'open' }, 403);
  await officer('PATCH', `/drives/${drive._id}/status`, { status: 'open' });

  await student('POST', '/applications', { drive: drive._id }, 403);
  await student('PUT', '/students/me', { cgpa: 8.2, skills: ['Go'] });
  const fake = new FormData();
  fake.set('resume', new Blob(['not a pdf'], { type: 'application/pdf' }), 'cv.pdf');
  await student('POST', '/students/me/resumes', fake, 400);
  const form = new FormData();
  form.set('resume', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'cv.pdf');
  const profile = await student('POST', '/students/me/resumes', form, 201);
  assert.equal(await student('GET', `/students/${profile.userId}/resumes/${profile.resumes[0]._id}`), '%PDF-1.4 test');
  await officer('PATCH', `/students/${profile._id}/verify`, { verified: true });
  await student('PUT', '/students/me', { cgpa: 9.9 }, 403);

  const application = await student('POST', '/applications', { drive: drive._id }, 201);
  await student('POST', '/applications', { drive: drive._id }, 409);
  const id = application._id;
  const slot = { application: id, scheduledAt: inDays(2), mode: 'Online', venue: 'https://meet.example.com/room' };
  await recruiter('POST', '/interviews', { ...slot, round: 'aptitude' }, 409);
  await recruiter('PATCH', '/applications/status', { ids: [id], status: 'shortlisted' });

  const cancelled = await recruiter('POST', '/interviews', { ...slot, round: 'aptitude' }, 201);
  await recruiter('DELETE', `/interviews/${cancelled._id}`);
  for (const round of ['aptitude', 'technical', 'hr']) {
    const interview = await recruiter('POST', '/interviews', { ...slot, round }, 201);
    await recruiter('PUT', `/interviews/${interview._id}`, { ...slot, scheduledAt: inDays(3) });
    await recruiter('PATCH', `/interviews/${interview._id}/result`, { result: 'pass', score: 82 });
  }
  assert.equal((await student('GET', `/applications/${id}`)).status, 'selected');

  const terms = { application: id, role: 'Platform Engineer', ctc: 20, respondBy: inDays(7), joiningDate: inDays(90) };
  const offer = await recruiter('POST', '/offers', terms, 201);
  await officer('PATCH', `/offers/${offer._id}/confirm`, undefined, 409);
  await student('PATCH', `/offers/${offer._id}/respond`, { decision: 'accepted' });
  await officer('PATCH', `/offers/${offer._id}/confirm`);
  assert.equal((await student('GET', '/students/me')).placed, true);

  await officer('PATCH', `/offers/${offer._id}/revoke`);
  assert.equal((await student('GET', '/students/me')).placed, false);
  await recruiter('POST', '/offers', terms, 201);
  assert.ok((await student('GET', '/notifications')).total > 0);
});

test('administration, search, paging and password changes', async () => {
  const admin = await signIn('admin@crms.demo');
  const page = await admin('GET', '/students?limit=5&page=2&sort=cgpa&order=asc');
  assert.equal(page.items.length, 5);
  assert.ok(page.items[0].cgpa <= page.items[4].cgpa);
  assert.equal((await admin('GET', '/students?q=student%40crms.demo')).total, 1);
  await admin('GET', '/students?q=(%5B');

  const created = await admin('POST', '/admin/users', { name: 'Temp Officer', email: 'temp@crms.demo', password: 'Passw0rd1', role: 'officer' }, 201);
  const temp = await signIn('temp@crms.demo', 'Passw0rd1');
  await admin('PUT', `/admin/users/${created.id}`, { name: 'Temp Officer', email: 'temp@crms.demo', active: false });
  await temp('GET', '/dashboard', undefined, 401);
  await admin('DELETE', `/admin/users/${created.id}`);

  const settings = await admin('GET', '/admin/settings');
  await admin('PUT', '/admin/settings', { ...settings, departments: ['CSE'] }, 409);
  await admin('PUT', '/admin/settings', settings);

  const company = await admin('POST', '/companies', { name: 'Temp Co', industry: 'IT' }, 201);
  await admin('PUT', `/companies/${company._id}`, { name: 'Temp Co', industry: 'Software' });
  await admin('DELETE', `/companies/${company._id}`);

  const note = await admin('POST', '/announcements', { title: 'Hello', body: 'World', audience: 'all' }, 201);
  await admin('PUT', `/announcements/${note._id}`, { title: 'Hello again', body: 'World', audience: 'all' });
  await admin('DELETE', `/announcements/${note._id}`);

  const newcomer = await admin('POST', '/students', { name: 'Temp Student', email: 'temps@crms.demo', password: 'Passw0rd1', rollNo: 'TMP1', department: 'IT', batch: 2031 }, 201);
  await admin('DELETE', `/students/${newcomer._id}`);

  const officer = await signIn('officer@crms.demo');
  const other = await signIn('officer@crms.demo');
  await officer('POST', '/auth/change-password', { current: DEMO_PASSWORD, password: 'Changed123' });
  await officer('GET', '/dashboard');
  await other('GET', '/dashboard', undefined, 401);
});

test('deployment concerns: health, CORS, origin checks and first administrator', async () => {
  assert.equal((await fetch(`${base}/health`)).status, 200);
  const allowed = await fetch(`${base}/auth/meta`, { headers: { origin: 'https://portal.example.com' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://portal.example.com');
  const other = await fetch(`${base}/auth/meta`, { headers: { origin: 'https://evil.example.com' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
  const post = (origin: string) => fetch(`${base}/auth/logout`, { method: 'POST', headers: { origin } });
  assert.equal((await post('https://portal.example.com')).status, 200);
  assert.equal((await post('https://evil.example.com')).status, 403);

  const { config } = await import('../src/config.js');
  const { ensureAdmin } = await import('../src/lib/bootstrap.js');
  const { User } = await import('../src/models.js');
  Object.assign(config, { adminEmail: 'root@example.com', adminPassword: 'a-long-private-password' });
  await ensureAdmin();
  assert.equal(await User.countDocuments({ email: 'root@example.com' }), 0, 'an admin already exists');
  await User.deleteMany({ role: 'admin' });
  await ensureAdmin();
  assert.equal(await User.countDocuments({ email: 'root@example.com', role: 'admin' }), 1);
});

test('repeated sign-in attempts for one account are throttled', async () => {
  process.env.NODE_ENV = 'production'; // the limiter is skipped under NODE_ENV=test
  try {
    const attempt = (address: string) => fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: address, password: 'wrong' }) });
    const codes: number[] = [];
    for (let i = 0; i < 16; i++) codes.push((await attempt('victim@example.com')).status);
    assert.deepEqual([codes[0], codes[15]], [401, 429]);
    assert.equal((await attempt('someone-else@example.com')).status, 401);
  } finally {
    process.env.NODE_ENV = 'test';
  }
});
