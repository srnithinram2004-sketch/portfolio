import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Download, FileText, Pencil, Plus, ShieldCheck, Star, Trash2, Upload, X } from 'lucide-react';
import { api, API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import { date } from '../lib/format';
import { Badge, Empty, ErrorState, Loading, PageHeader, Section, useAction } from '../components/ui';
import { Form, FormModal, type Field, type FormSpec } from '../components/form';
import { ResourceTable } from '../components/table';
import { Bars } from '../components/charts';

const personalFields: Field[] = [
  { name: 'name', label: 'Full name', required: true }, { name: 'phone', label: 'Phone' },
  { name: 'linkedin', label: 'LinkedIn URL', type: 'url' }, { name: 'github', label: 'GitHub URL', type: 'url' },
  { name: 'skills', label: 'Skills', type: 'tags', full: true, hint: 'Comma separated, e.g. React, SQL, Python' },
  { name: 'about', label: 'About', type: 'textarea' },
];
const academicFields = (departments: string[]): Field[] => [
  { name: 'department', label: 'Department', type: 'select', options: departments, required: true },
  { name: 'batch', label: 'Graduating year', type: 'number', required: true },
  { name: 'cgpa', label: 'CGPA', type: 'number', step: 'any', min: 0, max: 10, required: true },
  { name: 'backlogs', label: 'Active backlogs', type: 'number', min: 0, required: true },
  { name: 'tenth', label: 'Class 10 %', type: 'number', step: 'any', min: 0, max: 100, required: true },
  { name: 'twelfth', label: 'Class 12 / Diploma %', type: 'number', step: 'any', min: 0, max: 100, required: true },
];

const semesterFields = (): Field[] => Array.from({ length: 8 }, (_, i) => ({ name: `s${i + 1}`, label: `Semester ${i + 1} SGPA`, type: 'number', step: 'any', min: 0, max: 10 }));
const semesterValues = (list: any[]) => Object.fromEntries(list.map((s) => [`s${s.semester}`, s.sgpa]));
const toSemesters = (v: Record<string, unknown>) => Object.entries(v).filter(([, x]) => x !== '').map(([k, x]) => ({ semester: Number(k.slice(1)), sgpa: Number(x) }));

function Records({ s }: { s: any }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        {[['Roll no', s.rollNo], ['Department', s.department], ['Batch', s.batch], ['CGPA', s.cgpa], ['Backlogs', s.backlogs], ['Class 10', `${s.tenth}%`], ['Class 12', `${s.twelfth}%`], ['Phone', s.phone || '—']]
          .map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
      </dl>
      {s.semesters.length > 0 && <div className="mt-5"><h3 className="mb-2 text-sm font-semibold">SGPA by semester</h3>
        <Bars height={180} data={[...s.semesters].sort((a, b) => a.semester - b.semester).map((x: any) => ({ sem: `S${x.semester}`, sgpa: x.sgpa }))} x="sem" series={[{ key: 'sgpa', label: 'SGPA' }]} /></div>}
    </>
  );
}

export function Profile() {
  const { meta } = useAuth();
  const { data: s, error, loading, reload } = useFetch('/students/me');
  const file = useRef<HTMLInputElement>(null);
  const { run, busy } = useAction();
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!s || (loading && !s)) return <Loading />;

  const save = saver(run, reload);
  const upload = async (f?: File) => {
    if (!f) return;
    const form = new FormData();
    form.set('resume', f);
    await save(async () => {
      if (f.size > 5 * 1024 * 1024) throw new Error('File must be 5 MB or smaller');
      await api('/students/me/resumes', 'POST', form);
    }, 'Resume uploaded');
    if (file.current) file.current.value = '';
  };

  return (
    <>
      <PageHeader title="My profile" subtitle={<>{s.rollNo} · {s.email} <span className="ml-2"><Badge value={s.verified ? 'verified' : 'unverified'} /></span> {s.placed && <Badge value="placed" />}</>} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Section title="Personal details and skills">
            <Form fields={personalFields} initial={s} submitLabel="Save details" onSubmit={async (v) => { await api('/students/me', 'PUT', v); reload(); }} key={`p${s.updatedAt}`} />
          </Section>
          <Section title="Resumes">
            {s.resumes.length ? <ul className="mb-4 space-y-2">
              {s.resumes.map((r: any) => (
                <li key={r._id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
                  <FileText size={20} className="text-brand-2" />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{r.originalName}</div><div className="text-xs text-muted">{(r.size / 1024).toFixed(0)} KB · {date(r.uploadedAt)}</div></div>
                  {r.isPrimary ? <Badge value="primary" /> : <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save(() => api(`/students/me/resumes/${r._id}/primary`, 'PATCH'), 'Primary resume updated')}><Star size={13} />Make primary</button>}
                  <a className="btn btn-ghost btn-sm" href={`${API_URL}/students/${s.userId}/resumes/${r._id}`} aria-label={`Download ${r.originalName}`}><Download size={13} /></a>
                  <button className="btn btn-danger btn-sm" disabled={busy} aria-label={`Delete ${r.originalName}`} onClick={() => run(async () => { await api(`/students/me/resumes/${r._id}`, 'DELETE'); reload(); }, 'Resume deleted', { title: 'Delete resume?', body: r.originalName, confirm: 'Delete', danger: true })}><Trash2 size={13} /></button>
                </li>
              ))}
            </ul> : <Empty text="No resume yet. Upload one to apply for drives." />}
            <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            <button className="btn btn-primary w-full" disabled={busy} onClick={() => file.current?.click()}><Upload size={15} />Upload PDF (max 5 MB)</button>
          </Section>
        </div>
        <Section title="Academic records">
          {s.verified ? <>
            <p className="mb-4 flex gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-xs"><ShieldCheck size={16} className="shrink-0" />Verified by the placement office. Contact them to change these records.</p>
            <Records s={s} />
          </> : <Form key={`a${s.updatedAt}`} fields={[...academicFields(meta.departments), ...semesterFields()]} initial={{ ...s, ...semesterValues(s.semesters) }} submitLabel="Save academics"
            onSubmit={async (v) => {
              const { department, batch, cgpa, backlogs, tenth, twelfth, ...sem } = v;
              await api('/students/me', 'PUT', { department, batch, cgpa, backlogs, tenth, twelfth, semesters: toSemesters(sem) });
              reload();
            }} />}
        </Section>
      </div>
    </>
  );
}

const saver = (run: ReturnType<typeof useAction>['run'], reload: () => void) => (work: () => Promise<unknown>, success: string) => run(async () => { await work(); reload(); }, success);

export function Students() {
  const { meta } = useAuth();
  const navigate = useNavigate();
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const { run } = useAction();
  const create: FormSpec = {
    title: 'Add student', submitLabel: 'Create student', success: 'Student added',
    fields: [
      { name: 'name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'password', label: 'Temporary password', type: 'password', required: true, autoComplete: 'new-password' }, { name: 'rollNo', label: 'Roll number', required: true },
      ...academicFields(meta.departments).slice(0, 4),
    ],
    initial: { cgpa: 0, backlogs: 0, batch: new Date().getFullYear() + (new Date().getMonth() >= 5 ? 1 : 0) },
    submit: (v) => api('/students', 'POST', v),
  };
  return (
    <>
      <PageHeader title="Students" subtitle="Academic records, verification and placement status" actions={<button className="btn btn-primary" onClick={() => setSpec(create)}><Plus size={16} />Add student</button>} />
      <ResourceTable<any> endpoint="/students" version={version} searchLabel="Search name, roll number, email or skill" emptyText="No students match"
        filters={[
          { name: 'department', label: 'Department', options: meta.departments.map((d) => ({ value: d, label: d })) },
          { name: 'placed', label: 'Placement', options: [{ value: 'true', label: 'Placed' }, { value: 'false', label: 'Not placed' }] },
          { name: 'verified', label: 'Verification', options: [{ value: 'true', label: 'Verified' }, { value: 'false', label: 'Unverified' }] },
        ]}
        onRowClick={(s) => navigate(`/students/${s._id}`)}
        columns={[
          { key: 'name', label: 'Name', sortable: true, render: (s) => <div><div className="font-semibold">{s.name}</div><div className="text-xs text-muted">{s.email}</div></div> },
          { key: 'rollNo', label: 'Roll no', sortable: true }, { key: 'department', label: 'Dept', sortable: true },
          { key: 'cgpa', label: 'CGPA', sortable: true }, { key: 'backlogs', label: 'Backlogs', sortable: true },
          { key: 'verified', label: 'Status', render: (s) => <Badge value={s.placed ? 'placed' : s.verified ? 'verified' : 'unverified'} /> },
        ]}
        actions={(s, reload) => (
          <>
            <button className="btn btn-ghost btn-sm" onClick={() => run(async () => { await api(`/students/${s._id}/verify`, 'PATCH', { verified: !s.verified }); reload(); }, s.verified ? 'Verification removed' : 'Student verified')}>{s.verified ? 'Unverify' : 'Verify'}</button>
            <button className="btn btn-danger btn-sm" aria-label={`Delete ${s.name}`} onClick={() => run(async () => { await api(`/students/${s._id}`, 'DELETE'); reload(); }, 'Student deleted',
              { title: 'Delete student?', body: `${s.name}’s account, resumes, applications and offers will be removed permanently.`, confirm: 'Delete', danger: true })}><Trash2 size={13} /></button>
          </>
        )} />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

export function StudentDetail() {
  const { id } = useParams();
  const { meta } = useAuth();
  const navigate = useNavigate();
  const { data: s, error, loading, reload } = useFetch(`/students/${id}`);
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const { run } = useAction();
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!s || (loading && s._id !== id)) return <Loading />;
  const edit: FormSpec = {
    title: 'Edit student', submitLabel: 'Save changes', success: 'Student updated', initial: { ...s, ...semesterValues(s.semesters) },
    fields: [...personalFields, ...academicFields(meta.departments), ...semesterFields()],
    submit: (v) => {
      const semesters = toSemesters(Object.fromEntries(Object.entries(v).filter(([k]) => /^s\d$/.test(k))));
      return api(`/students/${id}`, 'PUT', { ...Object.fromEntries(Object.entries(v).filter(([k]) => !/^s\d$/.test(k))), semesters });
    },
  };
  return (
    <>
      <PageHeader title={s.name} subtitle={<>{s.email} <span className="ml-2"><Badge value={s.verified ? 'verified' : 'unverified'} /></span> {s.placed && <Badge value="placed" />}</>}
        actions={<>
          <button className="btn btn-primary" onClick={() => run(async () => { await api(`/students/${id}/verify`, 'PATCH', { verified: !s.verified }); reload(); }, s.verified ? 'Verification removed' : 'Student verified')}>
            {s.verified ? <X size={15} /> : <Check size={15} />}{s.verified ? 'Remove verification' : 'Verify profile'}</button>
          <button className="btn btn-ghost" onClick={() => setSpec(edit)}><Pencil size={15} />Edit</button>
          <button className="btn btn-ghost" onClick={() => navigate('/students')}>Back to list</button>
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Academic records" className="lg:col-span-2"><Records s={s} /></Section>
        <div className="space-y-4">
          <Section title="Skills and links">
            <div className="flex flex-wrap gap-1.5">{s.skills.length ? s.skills.map((k: string) => <Badge key={k} value={k} />) : <span className="text-sm text-muted">None listed</span>}</div>
            <p className="mt-3 text-sm text-slate-300">{s.about}</p>
            {[s.linkedin, s.github].filter(Boolean).map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm text-brand-2 hover:underline">{u}</a>)}
          </Section>
          <Section title="Resumes">
            {s.resumes.length ? s.resumes.map((r: any) => <a key={r._id} className="btn btn-ghost mb-2 w-full" href={`${API_URL}/students/${s.userId}/resumes/${r._id}`}><Download size={15} /><span className="truncate">{r.originalName}</span></a>) : <Empty text="No resume uploaded" />}
          </Section>
        </div>
      </div>
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={reload} />
    </>
  );
}

const companyFields: Field[] = [
  { name: 'name', label: 'Company name', required: true }, { name: 'industry', label: 'Industry', required: true },
  { name: 'website', label: 'Website', type: 'url' }, { name: 'location', label: 'Location' },
  { name: 'contactName', label: 'Contact person' }, { name: 'contactEmail', label: 'Contact email', type: 'email' },
  { name: 'description', label: 'Description', type: 'textarea' },
];

export function Companies() {
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const navigate = useNavigate();
  const { run } = useAction();
  const form = (c?: any): FormSpec => ({
    title: c ? 'Edit company' : 'Register company', fields: companyFields, initial: c, submitLabel: c ? 'Save changes' : 'Register', success: c ? 'Company updated' : 'Company registered',
    submit: (v) => api(c ? `/companies/${c._id}` : '/companies', c ? 'PUT' : 'POST', v),
  });
  return (
    <>
      <PageHeader title="Companies" subtitle="Approve recruiters and manage company records" actions={<button className="btn btn-primary" onClick={() => setSpec(form())}><Plus size={16} />Register company</button>} />
      <ResourceTable<any> endpoint="/companies" version={version} searchLabel="Search name, industry or location" emptyText="No companies match"
        filters={[{ name: 'status', label: 'Status', options: ['pending', 'approved', 'rejected'] }]}
        columns={[
          { key: 'name', label: 'Company', sortable: true, render: (c) => <div><div className="font-semibold">{c.name}</div><div className="text-xs text-muted">{c.location}</div></div> },
          { key: 'industry', label: 'Industry', sortable: true },
          { key: 'contactEmail', label: 'Contact' },
          { key: 'drives', label: 'Drives', sortable: true, render: (c) => <button className="text-brand-2 hover:underline" onClick={() => navigate(`/drives?company=${c._id}`)}>{c.drives} drive(s)</button> },
          { key: 'status', label: 'Status', render: (c) => <Badge value={c.status} /> },
        ]}
        actions={(c, reload) => {
          const status = (s: string) => run(async () => { await api(`/companies/${c._id}/status`, 'PATCH', { status: s }); reload(); }, `Company ${s}`, { title: `Mark ${c.name} ${s}?`, body: 'Their recruiters will be notified.', confirm: 'Confirm', danger: s === 'rejected' });
          return (
            <>
              {c.status !== 'approved' && <button className="btn btn-primary btn-sm" onClick={() => status('approved')}>Approve</button>}
              {c.status !== 'rejected' && <button className="btn btn-ghost btn-sm" onClick={() => status('rejected')}>Reject</button>}
              <button className="btn btn-ghost btn-sm" aria-label={`Edit ${c.name}`} onClick={() => setSpec(form(c))}><Pencil size={13} /></button>
              <button className="btn btn-danger btn-sm" aria-label={`Delete ${c.name}`} onClick={() => run(async () => { await api(`/companies/${c._id}`, 'DELETE'); reload(); }, 'Company deleted',
                { title: 'Delete company?', body: `${c.name} will be removed and its recruiter accounts deactivated.`, confirm: 'Delete', danger: true })}><Trash2 size={13} /></button>
            </>
          );
        }} />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

export function CompanyProfile() {
  const { user } = useAuth();
  const { data: c, error, reload } = useFetch(`/companies/${user!.company}`);
  const { run } = useAction();
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!c) return <Loading />;
  return (
    <>
      <PageHeader title="Company profile" subtitle={<>Shown to students on your postings <span className="ml-2"><Badge value={c.status} /></span></>} />
      <Section title={c.name} className="max-w-3xl">
        <Form key={c.updatedAt} initial={c} submitLabel="Save profile" fields={companyFields.map((f) => (f.name === 'name' && c.status === 'approved' ? { ...f, disabled: true } : f))}
          onSubmit={async (v) => { await api(`/companies/${c._id}`, 'PUT', { name: c.name, ...v }); await run(async () => reload(), 'Company profile saved'); }} />
      </Section>
    </>
  );
}
