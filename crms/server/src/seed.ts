import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import {
  Announcement, Application, AuditLog, Company, Drive, Interview, Notification, Offer, ResumeFile, Setting, Student, User,
} from './models.js';

export const DEMO_PASSWORD = process.env.SEED_PASSWORD || 'Demo@1234';
const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);

/** A minimal, valid one-page PDF so demo resumes open in a viewer. */
function pdf(lines: string[]) {
  const text = lines.map((l, i) => `BT /F1 ${i ? 12 : 20} Tf 60 ${760 - i * 26} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

export async function seed() {
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const now = new Date();
  const batch = now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();

  await Setting.create({ key: 'main' });
  await User.create([
    { name: 'Aarav Menon', email: 'admin@crms.demo', role: 'admin', passwordHash },
    { name: 'Dr. Kavitha Raman', email: 'officer@crms.demo', role: 'officer', passwordHash },
  ]);

  const companyData = [
    ['Nimbus Cloud Labs', 'Cloud Computing', 'Bengaluru', 'Cloud infrastructure and developer tooling.', 'approved'],
    ['Vertex Analytics', 'Data & AI', 'Hyderabad', 'Decision intelligence for retail and finance.', 'approved'],
    ['Quanta Semiconductors', 'Electronics', 'Chennai', 'Embedded systems and chip design services.', 'approved'],
    ['Meridian Fintech', 'Financial Services', 'Mumbai', 'Payments and lending platforms.', 'approved'],
    ['Atlas Infraworks', 'Engineering', 'Pune', 'Sustainable civil and mechanical engineering.', 'approved'],
    ['Lumen Health Tech', 'Healthcare', 'Coimbatore', 'Software for hospitals and diagnostics.', 'pending'],
  ];
  const companies = await Company.insertMany(companyData.map(([name, industry, location, description, status]) => ({
    name, industry, location, description, status, website: `https://www.example.com/${name.split(' ')[0].toLowerCase()}`,
    contactName: 'Talent Team', contactEmail: `careers@${name.split(' ')[0].toLowerCase()}.example.com`,
  } as any)));
  await User.create([
    { name: 'Rohan Iyer', email: 'recruiter@crms.demo', role: 'recruiter', company: companies[0]._id, passwordHash },
    { name: 'Sneha Kapoor', email: 'vertex@crms.demo', role: 'recruiter', company: companies[1]._id, passwordHash },
    { name: 'Farhan Ali', email: 'lumen@crms.demo', role: 'recruiter', company: companies[5]._id, passwordHash },
  ]);

  const first = ['Priya', 'Arjun', 'Divya', 'Karthik', 'Ananya', 'Vikram', 'Meera', 'Nikhil', 'Harini', 'Sanjay', 'Aisha', 'Rahul', 'Keerthi', 'Aditya', 'Pooja', 'Surya', 'Lakshmi', 'Imran', 'Deepa', 'Varun'];
  const last = ['Sharma', 'Nair', 'Reddy', 'Kumar', 'Das', 'Pillai', 'Joseph', 'Bose'];
  const departments = ['CSE', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'];
  const skillSets: Record<string, string[]> = {
    CSE: ['JavaScript', 'React', 'Node.js', 'MongoDB', 'Java', 'SQL', 'Python'], IT: ['Python', 'SQL', 'Java', 'AWS', 'JavaScript', 'Linux'],
    ECE: ['C', 'Embedded C', 'VLSI', 'MATLAB', 'Python'], EEE: ['MATLAB', 'PLC', 'C', 'Python'],
    MECH: ['AutoCAD', 'SolidWorks', 'ANSYS'], CIVIL: ['AutoCAD', 'STAAD Pro', 'Revit'],
  };
  const students = [];
  for (let i = 0; i < 48; i++) {
    const name = i === 0 ? 'Priya Sharma' : `${first[i % first.length]} ${last[(i * 3 + Math.floor(i / 8)) % last.length]}`;
    const department = i === 0 ? 'CSE' : departments[[0, 0, 1, 2, 0, 1, 3, 4, 2, 5][i % 10]];
    const email = i === 0 ? 'student@crms.demo' : `${name.toLowerCase().replace(' ', '.')}${i}@crms.demo`;
    const cgpa = i === 0 ? 8.7 : Math.round((6.2 + ((i * 37) % 36) / 10) * 100) / 100;
    const user = await User.create({ name, email, role: 'student', passwordHash });
    const resumeId = new mongoose.Types.ObjectId();
    const pool = skillSets[department];
    const skills = i === 0 ? ['JavaScript', 'React', 'Node.js', 'MongoDB', 'SQL', 'Python'] : pool.filter((_, k) => (k + i) % 4 !== 0);
    const content = pdf([name, `${department} | Batch ${batch} | CGPA ${cgpa}`, `Skills: ${skills.join(', ')}`, 'Demo resume']);
    await ResumeFile.create({ _id: resumeId, student: user._id, data: Buffer.from(content) });
    students.push(await Student.create({
      user: user._id, rollNo: `${String(batch - 4).slice(2)}${department}${String(i + 1).padStart(3, '0')}`, department, batch, cgpa,
      backlogs: i % 11 === 5 ? 1 : 0, tenth: 78 + (i % 20), twelfth: 74 + (i % 23), skills, phone: `+91 98${String(40000000 + i * 7919).slice(0, 8)}`,
      about: `Final-year ${department} student interested in building useful things.`,
      semesters: [1, 2, 3, 4, 5, 6].map((s) => ({ semester: s, sgpa: Math.min(10, Math.round((cgpa + ((s * i) % 5 - 2) / 10) * 100) / 100) })),
      resumes: [{ _id: resumeId, originalName: `${name.replace(' ', '_')}_Resume.pdf`, size: content.length, isPrimary: true }],
      verified: i % 13 !== 7,
    }));
  }

  const driveData: [number, string, string, number, number, number, string[], string[], number, number, string][] = [
    // company, title, type, ctc, minCgpa, backlogs, departments, skills, deadline, drive, status
    [0, 'Software Development Engineer', 'Full-time', 18, 7.5, 0, ['CSE', 'IT'], ['JavaScript'], 12, 20, 'open'],
    [0, 'Cloud Support Associate', 'Full-time', 9, 6.5, 1, ['CSE', 'IT', 'ECE'], [], 8, 15, 'open'],
    [1, 'Data Analyst Intern', 'Internship + PPO', 12, 7, 0, ['CSE', 'IT', 'ECE'], ['Python'], 18, 26, 'open'],
    [2, 'Embedded Systems Engineer', 'Full-time', 10.5, 7, 0, ['ECE', 'EEE'], ['C'], -20, -6, 'closed'],
    [3, 'Backend Engineer', 'Full-time', 22, 8, 0, ['CSE', 'IT'], ['SQL'], -45, -32, 'completed'],
    [4, 'Graduate Engineer Trainee', 'Full-time', 6.5, 6, 2, ['MECH', 'CIVIL', 'EEE'], ['AutoCAD'], 25, 35, 'open'],
    [1, 'ML Engineer', 'Full-time', 26, 8.5, 0, ['CSE'], ['Python'], -70, -55, 'completed'],
    [5, 'Full Stack Developer', 'Full-time', 11, 7, 0, ['CSE', 'IT'], ['React'], 30, 40, 'pending'],
  ];
  const drives = await Drive.insertMany(driveData.map(([c, title, type, ctc, minCgpa, maxBacklogs, depts, skills, deadline, drive, status]) => ({
    company: companies[c]._id, title, type, ctc, minCgpa, maxBacklogs, departments: depts, skills, batch, status,
    deadline: days(deadline), driveDate: days(drive), openings: 5 + c * 2, location: companies[c].location,
    description: `${companies[c].name} is hiring for ${title}. The process includes an aptitude test, a technical interview and an HR discussion.`,
  } as any)));

  const plans = ['accepted', 'offered', 'selected', 'hr', 'technical', 'aptitude', 'shortlisted', 'applied', 'rejected', 'accepted'];
  const order = ['applied', 'shortlisted', 'aptitude', 'technical', 'hr', 'selected', 'offered', 'accepted'];
  const taken = new Set<string>();
  let made = 0;
  for (const [d, drive] of drives.entries()) {
    if (drive.status === 'pending') continue;
    const eligible = students.filter((s, i) => i !== 0 && s.verified && s.cgpa >= drive.minCgpa && s.backlogs <= drive.maxBacklogs
      && drive.departments.includes(s.department) && drive.skills.every((k: string) => s.skills.includes(k)));
    for (const s of eligible.filter((s) => !taken.has(String(s.user))).slice(0, 7)) {
      let status: any = plans[made++ % plans.length];
      // Finished drives have outcomes; fresh drives are still early in the pipeline.
      if (drive.status === 'completed') status = made % 4 === 0 ? 'rejected' : 'accepted';
      if (drive.status === 'open' && ['accepted', 'offered'].includes(status)) status = 'shortlisted';
      if (status === 'accepted') taken.add(String(s.user));
      const createdAt = new Date(Math.min(Date.now() - DAY, drive.deadline.getTime() - (made % 9 + 2) * DAY - (d % 3) * 12 * DAY));
      const company = companies.find((c) => String(c._id) === String(drive.company))!;
      const app = await Application.create({
        drive: drive._id, company: company._id, student: s.user, resumeId: s.resumes[0]._id, status,
        history: [{ status: 'applied', by: 'Student', at: createdAt }, ...(status === 'applied' ? [] : [{ status, by: 'Recruiter', at: new Date() }])],
      });
      await Application.collection.updateOne({ _id: app._id }, { $set: { createdAt } });
      const stage = order.indexOf(status);
      const cleared = status === 'rejected' ? 0 : Math.min(3, Math.max(0, stage - 2));
      const rounds = ['aptitude', 'technical', 'hr'] as const;
      const pendingRound = status as (typeof rounds)[number];
      const base = { application: app._id, drive: drive._id, company: company._id, student: s.user, venue: 'Seminar Hall A' };
      for (let r = 0; r < (status === 'selected' || stage > 5 ? 3 : cleared); r++) {
        await Interview.create({ ...base, round: rounds[r], scheduledAt: new Date(drive.driveDate.getTime() + r * 3_600_000), result: 'pass', score: 70 + (made * 7 + r * 5) % 28, feedback: 'Strong performance.' });
      }
      if (['aptitude', 'technical', 'hr'].includes(status)) {
        await Interview.create({ ...base, round: pendingRound, scheduledAt: days(2 + made % 6), result: 'pending' });
      }
      if (status === 'offered' || status === 'accepted') {
        const confirmed = status === 'accepted' && made % 5 !== 0;
        const offer = await Offer.create({
          application: app._id, drive: drive._id, company: company._id, student: s.user, role: drive.title, ctc: drive.ctc,
          joiningDate: days(180), respondBy: days(14), status, confirmed, confirmedAt: confirmed ? new Date() : undefined,
        });
        await Offer.collection.updateOne({ _id: offer._id }, { $set: { createdAt: new Date(Math.min(Date.now(), drive.driveDate.getTime() + 3 * DAY)) } });
        if (confirmed) await Student.updateOne({ _id: s._id }, { placed: true });
      }
    }
  }

  // The demo student has one application in progress and room to try applying elsewhere.
  const me = students[0];
  const mine = await Application.create({
    drive: drives[0]._id, company: companies[0]._id, student: me.user, resumeId: me.resumes[0]._id, status: 'technical',
    history: [{ status: 'applied', by: 'Priya Sharma', at: days(-6) }, { status: 'shortlisted', by: 'Rohan Iyer', at: days(-4) }, { status: 'technical', by: 'Rohan Iyer', at: days(-1), note: 'technical round scheduled' }],
  });
  const mineBase = { application: mine._id, drive: drives[0]._id, company: companies[0]._id, student: me.user };
  await Interview.create([
    { ...mineBase, round: 'aptitude', scheduledAt: days(-2), venue: 'Online test portal', mode: 'Online', result: 'pass', score: 88 },
    { ...mineBase, round: 'technical', scheduledAt: days(3), venue: 'Lab 2', result: 'pending' },
  ]);

  await Announcement.create([
    { title: 'Placement season is open', body: 'Complete your profile and upload your latest resume before applying to drives.', audience: 'all', pinned: true, authorName: 'Dr. Kavitha Raman' },
    { title: 'Aptitude preparation workshop', body: 'A two-day workshop on quantitative aptitude and reasoning runs this weekend in Seminar Hall B.', audience: 'student', authorName: 'Dr. Kavitha Raman' },
    { title: 'Campus visit guidelines', body: 'Please share your interview panel details two days before the drive date.', audience: 'recruiter', authorName: 'Aarav Menon' },
  ]);
  const everyone = await User.find().select('_id role');
  await Notification.insertMany(everyone.map((u) => ({ user: u._id, title: 'Welcome to the placement portal', body: 'Your dashboard is ready.', link: '/' })));
  await AuditLog.insertMany([
    { actorName: 'Aarav Menon', actorRole: 'admin', action: 'create', entity: 'company', details: 'Nimbus Cloud Labs' },
    { actorName: 'Dr. Kavitha Raman', actorRole: 'officer', action: 'status:open', entity: 'drive', details: 'Software Development Engineer' },
    { actorName: 'Rohan Iyer', actorRole: 'recruiter', action: 'schedule', entity: 'interview', details: 'technical · Software Development Engineer' },
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // A shared or hosted database must never get the published demo password.
  const hosted = config.production || !/^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1|mongo)(:\d+)?(\/|$)/.test(config.mongoUri);
  if (hosted && (process.env.SEED_PASSWORD?.length ?? 0) < 10) {
    console.error('This is not a local database. Set SEED_PASSWORD (10+ characters) for the demo accounts.');
    process.exit(1);
  }
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  const existing = await User.countDocuments();
  if ((existing || hosted) && !process.argv.includes('--reset')) {
    console.error('This database is not empty or not local. Seeding erases it: run `npm run seed -- --reset` to confirm.');
    process.exitCode = 1;
  } else {
    await seed();
    console.log(`Seeded demo data. Password for every demo account: ${process.env.SEED_PASSWORD ? '(your SEED_PASSWORD)' : DEMO_PASSWORD}`);
    console.log('  admin@crms.demo · officer@crms.demo · student@crms.demo · recruiter@crms.demo');
  }
  await mongoose.disconnect();
}
