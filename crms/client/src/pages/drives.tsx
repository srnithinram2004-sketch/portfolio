import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, Check, CircleCheck, IndianRupee, MapPin, Pencil, Plus, Send, Trash2, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import { date, dateTime, lpa } from '../lib/format';
import { Badge, ErrorState, Loading, PageHeader, Section, Tilt, useAction } from '../components/ui';
import { FormModal, type Field, type FormSpec } from '../components/form';
import { ResourceTable } from '../components/table';

const TYPES = ['Full-time', 'Internship', 'Internship + PPO'];

function useDriveForm() {
  const { meta, isStaff } = useAuth();
  const { data } = useFetch(isStaff ? '/companies?limit=100' : null);
  const fields = (editing: boolean): Field[] => [
    ...(isStaff && !editing ? [{ name: 'company', label: 'Company', type: 'select', required: true, full: true,
      options: (data?.items ?? []).filter((c: any) => c.status !== 'rejected').map((c: any) => ({ value: c._id, label: c.status === 'pending' ? `${c.name} (pending approval)` : c.name })) } as Field] : []),
    { name: 'title', label: 'Job title', required: true },
    { name: 'type', label: 'Type', type: 'select', options: TYPES, required: true },
    { name: 'location', label: 'Location' },
    { name: 'ctc', label: 'Package (LPA)', type: 'number', step: 'any', min: 0, required: true },
    { name: 'openings', label: 'Openings', type: 'number', min: 1, required: true },
    { name: 'batch', label: 'Graduating batch', type: 'number', min: 2000, max: 2100, required: true },
    { name: 'minCgpa', label: 'Minimum CGPA', type: 'number', step: 'any', min: 0, max: 10, required: true },
    { name: 'maxBacklogs', label: 'Maximum backlogs', type: 'number', min: 0, required: true },
    { name: 'departments', label: 'Eligible departments (none selected = all)', type: 'multi', options: meta.departments },
    { name: 'skills', label: 'Required skills', type: 'tags', full: true, hint: 'Comma separated. Students need all of them.' },
    { name: 'deadline', label: 'Apply before', type: 'datetime', required: true },
    { name: 'driveDate', label: 'Drive date', type: 'datetime', required: true },
    { name: 'description', label: 'Description', type: 'textarea' },
  ];
  const now = new Date();
  return {
    ready: !isStaff || !!data,
    create: (): FormSpec => ({
      title: isStaff ? 'New recruitment drive' : 'Post a job', fields: fields(false), submitLabel: isStaff ? 'Create drive' : 'Submit for approval',
      success: isStaff ? 'Drive created' : 'Posting sent to the placement office',
      initial: { type: TYPES[0], openings: 1, minCgpa: 6, maxBacklogs: 0, batch: now.getFullYear() + (now.getMonth() >= 5 ? 1 : 0) },
      submit: (v) => api('/drives', 'POST', v),
    }),
    edit: (drive: any): FormSpec => ({
      title: 'Edit drive', fields: fields(true), submitLabel: 'Save changes', success: 'Drive updated', initial: drive,
      submit: (v) => api(`/drives/${drive._id}`, 'PUT', v),
    }),
  };
}

export function Drives() {
  const { user, isStaff } = useAuth();
  const [params, setParams] = useSearchParams();
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const forms = useDriveForm();
  const student = user!.role === 'student';

  // Dashboard shortcut: /drives?new=1 opens the form directly.
  useEffect(() => {
    if (params.get('new') && forms.ready && !student) { setSpec(forms.create()); setParams({}, { replace: true }); }
  }, [params, forms.ready]);

  return (
    <>
      <PageHeader title={user!.role === 'recruiter' ? 'Job postings' : 'Recruitment drives'}
        subtitle={student ? 'Openings for this season, checked against your profile' : 'Create, approve and manage openings'}
        actions={!student && <button className="btn btn-primary" disabled={!forms.ready} onClick={() => setSpec(forms.create())}><Plus size={16} />{isStaff ? 'New drive' : 'Post a job'}</button>} />
      <ResourceTable<any>
        endpoint="/drives" limit={9} version={version} searchLabel="Search title, company, skill or location" emptyText="No drives match these filters"
        filters={[
          { name: 'status', label: 'Status', options: student ? ['open', 'closed', 'completed'] : ['pending', 'open', 'closed', 'completed'] },
          { name: 'type', label: 'Type', options: TYPES },
          ...(student ? [{ name: 'eligible', label: 'Eligibility', options: [{ value: 'true', label: 'Eligible and open' }] }] : []),
        ]}
        sortOptions={[{ value: 'ctc', label: 'Package' }, { value: 'deadline', label: 'Deadline' }, { value: 'companyName', label: 'Company' }]}
        card={(d) => (
          <Tilt className="h-full">
            <Link to={`/drives/${d._id}`} className="glass flex h-full flex-col gap-3 p-5 transition hover:border-brand/60">
              <div className="flex items-start justify-between gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-2 font-display text-lg font-bold">{d.companyName[0]}</div>
                <div className="flex flex-wrap justify-end gap-1.5">
                  <Badge value={d.status} />
                  {student && (d.applicationStatus ? <Badge value={d.applicationStatus} /> : d.status === 'open' && <Badge value={d.eligible ? 'eligible' : 'not eligible'} />)}
                </div>
              </div>
              <div><h3 className="font-semibold">{d.title}</h3><p className="text-sm text-muted">{d.companyName} · {d.type}</p></div>
              <div className="mt-auto grid grid-cols-2 gap-2 text-xs text-muted">
                <span className="flex items-center gap-1.5"><IndianRupee size={13} />{lpa(d.ctc)}</span>
                <span className="flex items-center gap-1.5"><MapPin size={13} />{d.location || '—'}</span>
                <span className="flex items-center gap-1.5"><CalendarDays size={13} />Apply by {date(d.deadline)}</span>
                {!student && <span className="flex items-center gap-1.5"><Users size={13} />{d.applicants} applicant(s)</span>}
              </div>
            </Link>
          </Tilt>
        )}
      />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

export function DriveDetail() {
  const { id } = useParams();
  const { user, isStaff } = useAuth();
  const navigate = useNavigate();
  const { data: d, error, loading, reload } = useFetch(`/drives/${id}`);
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const forms = useDriveForm();
  const { run, busy } = useAction();

  if (error) return <ErrorState message={error} retry={reload} />;
  if (!d || (loading && d._id !== id)) return <Loading />;
  const role = user!.role;
  const canManage = isStaff || (role === 'recruiter' && d.status === 'pending');
  const open = d.status === 'open' && new Date(d.deadline) > new Date();
  const setStatus = (status: string, message: string) => run(async () => { await api(`/drives/${id}/status`, 'PATCH', { status }); reload(); }, message,
    { title: message.replace(/ed$/, '') + ' drive?', body: d.title, confirm: 'Confirm' });
  const applied = d.application && d.application.status !== 'withdrawn';
  const applyForm = (): FormSpec => ({
    title: `Apply to ${d.company.name}`, submitLabel: 'Submit application', success: 'Application submitted',
    fields: [{ name: 'resumeId', label: 'Resume to send', type: 'select', required: true, options: d.resumes.map((r: any) => ({ value: r._id, label: r.originalName })) }],
    initial: { resumeId: d.resumes.find((r: any) => r.isPrimary)?._id },
    submit: (v) => api('/applications', 'POST', { drive: id, resumeId: v.resumeId }),
  });

  return (
    <>
      <PageHeader title={d.title} subtitle={<>{d.company?.name} · {d.type} <span className="ml-2"><Badge value={d.status} /></span></>}
        actions={<>
          {role === 'student' && (applied
            ? <Link className="btn btn-ghost" to={`/applications/${d.application._id}`}><CircleCheck size={16} />View application</Link>
            : !open ? <button className="btn btn-ghost" disabled>Applications closed</button>
            : !d.eligibility.eligible ? <button className="btn btn-ghost" disabled>Not eligible</button>
            : !d.resumes.length ? <Link className="btn btn-primary" to="/profile">Upload a resume to apply</Link>
            : <button className="btn btn-primary" onClick={() => setSpec(applyForm())}><Send size={16} />Apply now</button>)}
          {role !== 'student' && <Link className="btn btn-ghost" to={`/applications?drive=${id}`}><Users size={16} />{d.applicants} applicant(s)</Link>}
          {isStaff && d.status !== 'open' && <button className="btn btn-primary" disabled={busy} onClick={() => setStatus('open', 'Opened')}>{d.status === 'pending' ? 'Approve & publish' : 'Reopen'}</button>}
          {role !== 'student' && d.status === 'open' && <button className="btn btn-ghost" disabled={busy} onClick={() => setStatus('closed', 'Closed')}>Close applications</button>}
          {isStaff && d.status === 'closed' && <button className="btn btn-ghost" disabled={busy} onClick={() => setStatus('completed', 'Completed')}>Mark completed</button>}
          {canManage && <button className="btn btn-ghost" disabled={!forms.ready} onClick={() => setSpec(forms.edit(d))}><Pencil size={15} />Edit</button>}
          {canManage && <button className="btn btn-danger" disabled={busy} onClick={async () => {
            if (await run(() => api(`/drives/${id}`, 'DELETE'), 'Drive deleted', { title: 'Delete drive?', body: `“${d.title}” will be removed permanently.`, confirm: 'Delete', danger: true })) navigate('/drives');
          }}><Trash2 size={15} />Delete</button>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="About the role">
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{d.description || 'No description provided.'}</p>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              {[['Package', lpa(d.ctc)], ['Openings', d.openings], ['Location', d.location || '—'], ['Apply before', dateTime(d.deadline)], ['Drive date', dateTime(d.driveDate)], ['Batch', d.batch]]
                .map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
            </dl>
          </Section>
          {isStaff && <Section title={`Eligible students (${d.eligibleCount})`}>
            <ResourceTable<any> endpoint={`/drives/${id}/eligible`} limit={5} searchLabel="Search eligible students" emptyText="No student currently meets the criteria"
              columns={[{ key: 'name', label: 'Name', sortable: true }, { key: 'rollNo', label: 'Roll no' }, { key: 'department', label: 'Dept' }, { key: 'cgpa', label: 'CGPA', sortable: true }]}
              onRowClick={(s) => navigate(`/students/${s._id}`)} />
          </Section>}
        </div>
        <div className="space-y-4">
          {d.eligibility && (
            <Section title="Your eligibility">
              <div className="mb-3"><Badge value={d.eligibility.eligible ? 'eligible' : 'not eligible'} /></div>
              <ul className="space-y-2.5 text-sm">
                {d.eligibility.checks.map((c: any) => (
                  <li key={c.label} className="flex gap-2.5">
                    {c.ok ? <Check size={17} className="shrink-0 text-emerald-300" aria-label="Met" /> : <X size={17} className="shrink-0 text-red-300" aria-label="Not met" />}
                    <div><div className="font-medium">{c.label}</div><div className="text-xs text-muted">{c.detail}</div></div>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Criteria">
            <ul className="space-y-1.5 text-sm text-slate-300">
              <li>CGPA {d.minCgpa} or higher</li><li>At most {d.maxBacklogs} backlog(s)</li>
              <li>Departments: {d.departments.join(', ') || 'All'}</li><li>Skills: {d.skills.join(', ') || 'None required'}</li>
            </ul>
          </Section>
          <Section title="Company">
            <p className="text-sm font-semibold">{d.company?.name}</p>
            <p className="text-xs text-muted">{d.company?.industry} · {d.company?.location}</p>
            <p className="mt-2 text-sm text-slate-300">{d.company?.description}</p>
            {d.company?.website && <a className="mt-2 inline-block text-sm text-brand-2 hover:underline" href={d.company.website} target="_blank" rel="noreferrer">Visit website</a>}
          </Section>
        </div>
      </div>
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={reload} />
    </>
  );
}
