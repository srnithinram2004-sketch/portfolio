import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, Download, X } from 'lucide-react';
import { api, API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import { date, dateTime, lpa, title } from '../lib/format';
import { Badge, Empty, ErrorState, Loading, PageHeader, Section, useAction } from '../components/ui';
import { FormModal, type Field, type FormSpec } from '../components/form';
import { ResourceTable, type Column } from '../components/table';

const IN_PROCESS = ['shortlisted', 'aptitude', 'technical', 'hr'];
const ROUNDS = ['aptitude', 'technical', 'hr'];
const STATUSES = ['applied', ...IN_PROCESS, 'selected', 'offered', 'accepted', 'declined', 'rejected', 'withdrawn'].map((s) => ({ value: s, label: title(s) }));

/* ---------- shared forms ---------- */
const slotFields: Field[] = [
  { name: 'scheduledAt', label: 'Date and time', type: 'datetime', required: true },
  { name: 'mode', label: 'Mode', type: 'select', options: ['On campus', 'Online'], required: true },
  { name: 'venue', label: 'Venue or meeting link', required: true },
];
const rescheduleForm = (i: any): FormSpec => ({
  title: `Reschedule ${title(i.round)} round`, fields: slotFields, initial: i, submitLabel: 'Save', success: 'Interview rescheduled',
  submit: (v) => api(`/interviews/${i._id}`, 'PUT', v),
});
const resultForm = (i: any): FormSpec => ({
  title: `${title(i.round)} round result`, submitLabel: 'Record result', success: 'Result recorded',
  fields: [
    { name: 'result', label: 'Outcome', type: 'select', required: true, options: [{ value: 'pass', label: 'Passed' }, { value: 'fail', label: 'Did not pass' }] },
    { name: 'score', label: 'Score (0–100)', type: 'number', min: 0, max: 100 },
    { name: 'feedback', label: 'Feedback', type: 'textarea' },
  ],
  submit: (v) => api(`/interviews/${i._id}/result`, 'PATCH', { ...v, score: v.score === '' ? undefined : v.score }),
});

function useInterviewActions(open: (s: FormSpec) => void) {
  const { run } = useAction();
  return (i: any, reload: () => void) => i.result === 'pending' && (
    <>
      <button className="btn btn-primary btn-sm" onClick={() => open(resultForm(i))}>Result</button>
      <button className="btn btn-ghost btn-sm" onClick={() => open(rescheduleForm(i))}>Reschedule</button>
      <button className="btn btn-danger btn-sm" onClick={() => run(async () => { await api(`/interviews/${i._id}`, 'DELETE'); reload(); }, 'Interview cancelled',
        { title: 'Cancel this interview?', body: 'The candidate will be notified.', confirm: 'Cancel interview', danger: true })}>Cancel</button>
    </>
  );
}

function OfferActions({ offer, reload }: { offer: any; reload: () => void }) {
  const { user, isStaff } = useAuth();
  const { run, busy } = useAction();
  const act = (path: string, body: object | undefined, success: string, ask: { title: string; body: string; confirm: string; danger?: boolean }) =>
    run(async () => { await api(`/offers/${offer._id}/${path}`, 'PATCH', body); reload(); }, success, ask);
  if (user!.role === 'student') {
    if (offer.status !== 'offered' || new Date(offer.respondBy) < new Date()) return null;
    return (
      <>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('respond', { decision: 'accepted' }, 'Offer accepted', { title: 'Accept this offer?', body: `${offer.role} at ${lpa(offer.ctc)}. This cannot be undone by you.`, confirm: 'Accept' })}>Accept</button>
        <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act('respond', { decision: 'declined' }, 'Offer declined', { title: 'Decline this offer?', body: offer.role, confirm: 'Decline', danger: true })}>Decline</button>
      </>
    );
  }
  const live = ['offered', 'accepted'].includes(offer.status);
  return (
    <>
      {isStaff && offer.status === 'accepted' && !offer.confirmed && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('confirm', undefined, 'Placement confirmed', { title: 'Confirm placement?', body: 'The student will be marked as placed.', confirm: 'Confirm' })}>Confirm placement</button>}
      {live && (isStaff || !offer.confirmed) && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act('revoke', undefined, 'Offer revoked', { title: 'Revoke this offer?', body: 'The candidate will be notified.', confirm: 'Revoke', danger: true })}>Revoke</button>}
    </>
  );
}

function useDecide() {
  const { run, busy } = useAction();
  return {
    busy,
    decide: (ids: string[], status: 'shortlisted' | 'selected' | 'rejected', done: () => void) => run(
      async () => { const r = await api('/applications/status', 'PATCH', { ids, status }); done(); if (r.skipped) throw new Error(`${r.updated} updated; ${r.skipped} were not at a stage that allows this`); },
      `Marked ${status}`,
      { title: `Mark ${ids.length} application(s) ${status}?`, body: 'Candidates are notified right away.', confirm: 'Confirm', danger: status === 'rejected' },
    ),
  };
}

export function Applications() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { decide, busy } = useDecide();
  const student = user!.role === 'student';
  const columns: Column[] = [
    ...(student ? [] : [
      { key: 'studentName', label: 'Candidate', sortable: true, render: (a: any) => <div><div className="font-semibold">{a.studentName}</div><div className="text-xs text-muted">{a.rollNo} · {a.department}</div></div> },
      { key: 'cgpa', label: 'CGPA', sortable: true },
    ]),
    { key: 'driveTitle', label: 'Role', sortable: true },
    { key: 'companyName', label: 'Company', sortable: true },
    { key: 'createdAt', label: 'Applied', sortable: true, render: (a) => date(a.createdAt) },
    { key: 'status', label: 'Status', sortable: true, render: (a) => <Badge value={a.status} /> },
  ];
  return (
    <>
      <PageHeader title={student ? 'My applications' : user!.role === 'recruiter' ? 'Applicants' : 'Applications'} subtitle="Open a row to see the full journey" />
      <ResourceTable<any> endpoint="/applications" columns={columns} searchLabel="Search candidate, role or company" emptyText="No applications yet"
        filters={[{ name: 'status', label: 'Status', options: STATUSES }]} onRowClick={(a) => navigate(`/applications/${a._id}`)}
        bulk={student ? undefined : (ids, done) => (
          <>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide(ids, 'shortlisted', done)}>Shortlist</button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide(ids, 'selected', done)}>Select</button>
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => decide(ids, 'rejected', done)}>Reject</button>
          </>
        )} />
    </>
  );
}

function Pipeline({ app }: { app: any }) {
  const steps = ['applied', 'shortlisted', ...ROUNDS, 'selected', 'offered', 'accepted'];
  const ended = ['rejected', 'withdrawn', 'declined'].includes(app.status);
  const reached = ended ? Math.max(0, ...app.history.map((h: any) => steps.indexOf(h.status))) : steps.indexOf(app.status);
  return (
    <ol className="flex gap-1 overflow-x-auto pb-1">
      {steps.map((s, i) => (
        <li key={s} className="min-w-20 flex-1" aria-current={s === app.status ? 'step' : undefined}>
          <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: i * 0.06 }} style={{ originX: 0 }}
            className={`h-1.5 rounded-full ${i > reached ? 'bg-white/10' : ended ? 'bg-red-400/70' : 'bg-gradient-to-r from-brand to-brand-2'}`} />
          <div className={`mt-2 flex items-center gap-1 text-xs ${i <= reached ? 'font-semibold' : 'text-muted'}`}>
            {i < reached && <Check size={12} />}{i === reached && ended && <X size={12} />}{title(s)}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ApplicationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: a, error, loading, reload } = useFetch(`/applications/${id}`);
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const interviewActions = useInterviewActions(setSpec);
  const { decide, busy } = useDecide();
  const { run } = useAction();

  if (error) return <ErrorState message={error} retry={reload} />;
  if (!a || (loading && a._id !== id)) return <Loading />;
  const student = user!.role === 'student';
  const pending = a.interviews.some((i: any) => i.result === 'pending');
  const passed = Math.max(-1, ...a.interviews.filter((i: any) => i.result === 'pass').map((i: any) => ROUNDS.indexOf(i.round)));
  const nextRounds = ROUNDS.slice(passed + 1);

  const schedule = (): FormSpec => ({
    title: 'Schedule interview', submitLabel: 'Schedule', success: 'Interview scheduled',
    fields: [{ name: 'round', label: 'Round', type: 'select', required: true, options: nextRounds.map((r) => ({ value: r, label: title(r) })) }, ...slotFields],
    submit: (v) => api('/interviews', 'POST', { ...v, application: id }),
  });
  const offer = (): FormSpec => ({
    title: 'Make an offer', submitLabel: 'Send offer', success: 'Offer sent', initial: { role: a.drive.title, ctc: a.drive.ctc },
    fields: [
      { name: 'role', label: 'Role', required: true },
      { name: 'ctc', label: 'Package (LPA)', type: 'number', step: 'any', min: 0.1, required: true },
      { name: 'respondBy', label: 'Respond by', type: 'datetime', required: true },
      { name: 'joiningDate', label: 'Joining date', type: 'date', required: true },
    ],
    submit: (v) => api('/offers', 'POST', { ...v, application: id }),
  });

  return (
    <>
      <PageHeader title={student ? a.driveTitle : a.studentName} subtitle={<>{student ? a.companyName : `${a.driveTitle} · ${a.companyName}`} <span className="ml-2"><Badge value={a.status} /></span></>}
        actions={<>
          {student ? (
            ['applied', ...IN_PROCESS, 'selected'].includes(a.status) && <button className="btn btn-danger" onClick={() => run(async () => { await api(`/applications/${id}/withdraw`, 'PATCH'); reload(); }, 'Application withdrawn',
              { title: 'Withdraw application?', body: 'Any scheduled interviews will be removed.', confirm: 'Withdraw', danger: true })}>Withdraw</button>
          ) : <>
            {a.status === 'applied' && <button className="btn btn-primary" disabled={busy} onClick={() => decide([a._id], 'shortlisted', reload)}>Shortlist</button>}
            {IN_PROCESS.includes(a.status) && !pending && nextRounds.length > 0 && <button className="btn btn-primary" onClick={() => setSpec(schedule())}>Schedule interview</button>}
            {IN_PROCESS.includes(a.status) && <button className="btn btn-ghost" disabled={busy} onClick={() => decide([a._id], 'selected', reload)}>Mark selected</button>}
            {a.status === 'selected' && <button className="btn btn-primary" onClick={() => setSpec(offer())}>Make offer</button>}
            {['applied', ...IN_PROCESS, 'selected'].includes(a.status) && <button className="btn btn-danger" disabled={busy} onClick={() => decide([a._id], 'rejected', reload)}>Reject</button>}
          </>}
          <Link className="btn btn-ghost" to={`/drives/${a.drive._id}`}>View drive</Link>
        </>} />
      <Section title="Progress" className="mb-4"><Pipeline app={a} /></Section>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="Interview rounds">
            {a.interviews.length ? <ul className="space-y-3">
              {a.interviews.map((i: any) => (
                <li key={i._id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><div className="font-semibold">{title(i.round)} round</div><div className="text-xs text-muted">{dateTime(i.scheduledAt)} · {i.mode} · <span className="break-all">{i.venue}</span></div></div>
                    <div className="flex items-center gap-2">{i.score !== undefined && !student && <span className="text-sm">{i.score}/100</span>}<Badge value={i.result} /></div>
                  </div>
                  {i.feedback && !student && <p className="mt-2 text-sm text-slate-300">{i.feedback}</p>}
                  {!student && i.result === 'pending' && <div className="mt-3 flex flex-wrap gap-2">{interviewActions(i, reload)}</div>}
                </li>
              ))}
            </ul> : <Empty text="No interviews scheduled yet" />}
          </Section>
          {a.offer && <Section title="Offer">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><div className="font-semibold">{a.offer.role} · {lpa(a.offer.ctc)}</div><div className="text-xs text-muted">Joining {date(a.offer.joiningDate)} · respond by {date(a.offer.respondBy)}</div></div>
              <div className="flex flex-wrap items-center gap-2"><Badge value={a.offer.confirmed ? 'confirmed' : a.offer.status} /><OfferActions offer={a.offer} reload={reload} /></div>
            </div>
          </Section>}
        </div>
        <div className="space-y-4">
          <Section title="Candidate">
            <dl className="space-y-2 text-sm">
              {[['Name', a.studentName], ['Email', a.studentEmail], ['Roll no', a.rollNo], ['Department', a.department], ['CGPA', a.cgpa], ['Backlogs', a.backlogs], ['Skills', a.skills?.join(', ')]]
                .map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right">{v ?? '—'}</dd></div>)}
            </dl>
            <a className="btn btn-ghost mt-4 w-full" href={`${API_URL}/students/${a.student._id}/resumes/${a.resumeId}`}><Download size={15} />Download resume</a>
          </Section>
          <Section title="History">
            <ol className="space-y-3 border-l border-line pl-4 text-sm">
              {[...a.history].reverse().map((h: any, i: number) => (
                <li key={i} className="relative"><span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand" />
                  <div className="font-medium">{title(h.status)}</div><div className="text-xs text-muted">{dateTime(h.at)} · {h.by}</div>{h.note && <div className="text-xs text-muted">{h.note}</div>}
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={reload} />
    </>
  );
}

export function Interviews() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const actions = useInterviewActions(setSpec);
  const student = user!.role === 'student';
  return (
    <>
      <PageHeader title="Interviews" subtitle={student ? 'Your aptitude, technical and HR rounds' : 'Schedule rounds from an applicant’s page'} />
      <ResourceTable<any> endpoint="/interviews" version={version} searchLabel="Search candidate, role or company" emptyText="No interviews to show"
        filters={[{ name: 'round', label: 'Round', options: ROUNDS.map((r) => ({ value: r, label: title(r) })) }, { name: 'result', label: 'Result', options: ['pending', 'pass', 'fail'] }]}
        onRowClick={(i) => navigate(`/applications/${i.application}`)}
        columns={[
          ...(student ? [] : [{ key: 'studentName', label: 'Candidate', sortable: true }]),
          { key: 'driveTitle', label: 'Role', sortable: true }, { key: 'companyName', label: 'Company' },
          { key: 'round', label: 'Round', sortable: true, render: (i: any) => title(i.round) },
          { key: 'scheduledAt', label: 'When', sortable: true, render: (i: any) => dateTime(i.scheduledAt) },
          { key: 'venue', label: 'Venue' },
          { key: 'result', label: 'Result', render: (i: any) => <Badge value={i.result} /> },
        ]}
        actions={student ? undefined : actions} />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

export function Offers() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const student = user!.role === 'student';
  return (
    <>
      <PageHeader title="Offers" subtitle={student ? 'Review and respond before the deadline' : 'Offers are made from a selected applicant’s page'} />
      <ResourceTable<any> endpoint="/offers" searchLabel="Search candidate, role or company" emptyText="No offers yet"
        filters={[{ name: 'status', label: 'Status', options: ['offered', 'accepted', 'declined', 'revoked'] }, { name: 'confirmed', label: 'Placement', options: [{ value: 'true', label: 'Confirmed' }, { value: 'false', label: 'Unconfirmed' }] }]}
        onRowClick={(o) => navigate(`/applications/${o.application}`)}
        columns={[
          ...(student ? [] : [{ key: 'studentName', label: 'Candidate', sortable: true }]),
          { key: 'role', label: 'Role' }, { key: 'companyName', label: 'Company', sortable: true },
          { key: 'ctc', label: 'Package', sortable: true, render: (o: any) => lpa(o.ctc) },
          { key: 'joiningDate', label: 'Joining', sortable: true, render: (o: any) => date(o.joiningDate) },
          { key: 'status', label: 'Status', sortable: true, render: (o: any) => <Badge value={o.confirmed ? 'confirmed' : o.status} /> },
        ]}
        actions={(o, reload) => <OfferActions offer={o} reload={reload} />} />
    </>
  );
}
