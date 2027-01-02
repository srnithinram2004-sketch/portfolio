import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import { ago, dateTime, title } from '../lib/format';
import { Badge, ErrorState, Loading, PageHeader, Section, useAction } from '../components/ui';
import { Form, FormModal, type Field, type FormSpec } from '../components/form';
import { ResourceTable } from '../components/table';

export function Announcements() {
  const { isStaff } = useAuth();
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const { run } = useAction();
  const form = (a?: any): FormSpec => ({
    title: a ? 'Edit announcement' : 'New announcement', submitLabel: a ? 'Save' : 'Publish', success: a ? 'Announcement updated' : 'Announcement published',
    initial: a ?? { audience: 'all' },
    fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'body', label: 'Message', type: 'textarea', required: true },
      { name: 'audience', label: 'Audience', type: 'select', required: true, options: [{ value: 'all', label: 'Everyone' }, { value: 'student', label: 'Students' }, { value: 'recruiter', label: 'Recruiters' }, { value: 'officer', label: 'Placement officers' }] },
      { name: 'pinned', label: 'Pin to top', type: 'checkbox' },
    ],
    submit: (v) => api(a ? `/announcements/${a._id}` : '/announcements', a ? 'PUT' : 'POST', v),
  });
  return (
    <>
      <PageHeader title="Announcements" subtitle="News from the placement office" actions={isStaff && <button className="btn btn-primary" onClick={() => setSpec(form())}><Plus size={16} />New announcement</button>} />
      <ResourceTable<any> endpoint="/announcements" limit={9} version={version} searchLabel="Search announcements" emptyText="No announcements yet"
        card={(a, reload) => (
          <article className="glass flex h-full flex-col gap-2 p-5">
            <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{a.title}</h3>{a.pinned && <Pin size={16} className="shrink-0 text-brand-2" aria-label="Pinned" />}</div>
            <p className="whitespace-pre-line text-sm text-slate-300">{a.body}</p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted">
              <span>{a.authorName} · {ago(a.createdAt)}</span>
              {isStaff && <span className="flex items-center gap-1.5">
                <Badge value={a.audience} />
                <button className="btn btn-ghost btn-sm" aria-label="Edit announcement" onClick={() => setSpec(form(a))}><Pencil size={13} /></button>
                <button className="btn btn-danger btn-sm" aria-label="Delete announcement" onClick={() => run(async () => { await api(`/announcements/${a._id}`, 'DELETE'); reload(); }, 'Announcement deleted', { title: 'Delete announcement?', body: a.title, confirm: 'Delete', danger: true })}><Trash2 size={13} /></button>
              </span>}
            </div>
          </article>
        )} />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

const bell = () => window.dispatchEvent(new Event('crms:notifications'));

export function Notifications() {
  const navigate = useNavigate();
  const [version, setVersion] = useState(0);
  const { run } = useAction();
  return (
    <>
      <PageHeader title="Notifications" actions={<button className="btn btn-ghost" onClick={async () => { await run(() => api('/notifications/read-all', 'PATCH'), 'All marked as read'); setVersion((v) => v + 1); bell(); }}><CheckCheck size={16} />Mark all read</button>} />
      <ResourceTable<any> endpoint="/notifications" version={version} searchLabel="Search notifications" emptyText="You’re all caught up"
        filters={[{ name: 'unread', label: 'Show', options: [{ value: 'true', label: 'Unread only' }] }]}
        columns={[
          { key: 'title', label: 'Notification', render: (n) => <div className="flex items-start gap-2">{!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-2" aria-label="Unread" />}<div><div className={n.read ? '' : 'font-semibold'}>{n.title}</div><div className="text-xs text-muted">{n.body}</div></div></div> },
          { key: 'createdAt', label: 'Received', sortable: true, render: (n) => ago(n.createdAt) },
        ]}
        actions={(n, reload) => (
          <>
            {!n.read && <button className="btn btn-ghost btn-sm" onClick={async () => { await run(() => api(`/notifications/${n._id}/read`, 'PATCH'), 'Marked as read'); reload(); bell(); }}>Mark read</button>}
            {n.link && <button className="btn btn-primary btn-sm" onClick={async () => { await api(`/notifications/${n._id}/read`, 'PATCH').catch(() => {}); navigate(n.link); }}>Open</button>}
            <button className="btn btn-danger btn-sm" aria-label="Delete notification" onClick={async () => { await run(() => api(`/notifications/${n._id}`, 'DELETE'), 'Notification removed'); reload(); bell(); }}><Trash2 size={13} /></button>
          </>
        )} />
    </>
  );
}

export function Users() {
  const { user } = useAuth();
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [version, setVersion] = useState(0);
  const companies = useFetch('/companies?limit=100');
  const { run } = useAction();
  const create = (): FormSpec => ({
    title: 'Add user', submitLabel: 'Create user', success: 'User created', initial: { role: 'officer' },
    fields: [
      { name: 'name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'password', label: 'Temporary password', type: 'password', required: true, autoComplete: 'new-password' },
      { name: 'role', label: 'Role', type: 'select', required: true, options: [{ value: 'officer', label: 'Placement officer' }, { value: 'recruiter', label: 'Recruiter' }, { value: 'admin', label: 'Admin' }], hint: 'Add students from the Students page' },
      { name: 'company', label: 'Company (recruiters only)', type: 'select', options: (companies.data?.items ?? []).map((c: any) => ({ value: c._id, label: c.name })) },
    ],
    submit: (v) => api('/admin/users', 'POST', v),
  });
  const edit = (u: any): FormSpec => ({
    title: `Edit ${u.name}`, submitLabel: 'Save changes', success: 'User updated', initial: { ...u, password: '' },
    fields: [
      { name: 'name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'password', label: 'Reset password', type: 'password', autoComplete: 'new-password', hint: 'Leave blank to keep the current one' },
      { name: 'active', label: 'Account active', type: 'checkbox' },
    ],
    submit: (v) => api(`/admin/users/${u._id}`, 'PUT', v),
  });
  return (
    <>
      <PageHeader title="Users" subtitle="Accounts and access" actions={<button className="btn btn-primary" onClick={() => setSpec(create())}><Plus size={16} />Add user</button>} />
      <ResourceTable<any> endpoint="/admin/users" version={version} searchLabel="Search name, email or company" emptyText="No users match"
        filters={[{ name: 'role', label: 'Role', options: ['admin', 'officer', 'student', 'recruiter'] }, { name: 'active', label: 'State', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }]}
        columns={[
          { key: 'name', label: 'Name', sortable: true, render: (u) => <div><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email}</div></div> },
          { key: 'role', label: 'Role', sortable: true, render: (u) => <>{title(u.role)}{u.companyName && <div className="text-xs text-muted">{u.companyName}</div>}</> },
          { key: 'lastLogin', label: 'Last sign-in', sortable: true, render: (u) => (u.lastLogin ? dateTime(u.lastLogin) : 'Never') },
          { key: 'active', label: 'State', render: (u) => <Badge value={u.active ? 'active' : 'inactive'} /> },
        ]}
        actions={(u, reload) => (
          <>
            <button className="btn btn-ghost btn-sm" onClick={() => setSpec(edit(u))}><Pencil size={13} />Edit</button>
            {u._id !== user!.id && <button className="btn btn-danger btn-sm" aria-label={`Delete ${u.name}`} onClick={() => run(async () => { await api(`/admin/users/${u._id}`, 'DELETE'); reload(); }, 'User deleted',
              { title: 'Delete user?', body: `${u.email} will be removed permanently.${u.role === 'student' ? ' Their applications and offers go too.' : ''}`, confirm: 'Delete', danger: true })}><Trash2 size={13} /></button>}
          </>
        )} />
      <FormModal spec={spec} onClose={() => setSpec(null)} onDone={() => setVersion((v) => v + 1)} />
    </>
  );
}

export function AuditLog() {
  return (
    <>
      <PageHeader title="Audit log" subtitle="Who changed what, newest first" />
      <ResourceTable<any> endpoint="/admin/audit" limit={20} searchLabel="Search person, action or details" emptyText="No entries match"
        filters={[{ name: 'entity', label: 'Area', options: ['session', 'student', 'company', 'drive', 'application', 'interview', 'offer', 'placement', 'announcement', 'user', 'settings', 'report'] }]}
        columns={[
          { key: 'createdAt', label: 'When', sortable: true, render: (l) => dateTime(l.createdAt) },
          { key: 'actorName', label: 'Who', sortable: true, render: (l) => <>{l.actorName}<div className="text-xs text-muted">{l.actorRole}</div></> },
          { key: 'action', label: 'Action', sortable: true }, { key: 'entity', label: 'Area', sortable: true }, { key: 'details', label: 'Details' },
        ]} />
    </>
  );
}

export function SettingsPage() {
  const { refreshMeta } = useAuth();
  const { data, error, reload } = useFetch('/admin/settings');
  const { run } = useAction();
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const fields: Field[] = [
    { name: 'collegeName', label: 'College name', required: true, full: true },
    { name: 'departments', label: 'Departments', type: 'tags', required: true, full: true, hint: 'Comma separated' },
    { name: 'studentRegistration', label: 'Allow students to register themselves', type: 'checkbox', full: true },
    { name: 'recruiterRegistration', label: 'Allow recruiters to register themselves', type: 'checkbox', full: true },
    { name: 'requireVerifiedProfile', label: 'Only verified students can apply', type: 'checkbox', full: true },
    { name: 'onePlacementPolicy', label: 'One offer per student: accepting an offer blocks further applications', type: 'checkbox', full: true },
  ];
  return (
    <>
      <PageHeader title="Settings" subtitle="Portal-wide rules" />
      <Section title="Placement rules" className="max-w-2xl">
        <Form key={data.updatedAt} fields={fields} initial={data} submitLabel="Save settings"
          onSubmit={async (v) => { await api('/admin/settings', 'PUT', v); await run(async () => { await refreshMeta(); reload(); }, 'Settings saved'); }} />
      </Section>
    </>
  );
}

export function Account() {
  const { user } = useAuth();
  const { run } = useAction();
  return (
    <>
      <PageHeader title="Account" subtitle={`${user!.name} · ${user!.email} · ${title(user!.role)}`} />
      <Section title="Change password" className="max-w-md">
        <Form columns={false} resetOnSubmit submitLabel="Change password"
          fields={[
            { name: 'current', label: 'Current password', type: 'password', required: true, autoComplete: 'current-password' },
            { name: 'password', label: 'New password', type: 'password', required: true, autoComplete: 'new-password', hint: 'Other devices will be signed out' },
          ]}
          onSubmit={async (v) => { await api('/auth/change-password', 'POST', v); await run(async () => {}, 'Password changed'); }} />
      </Section>
    </>
  );
}
