import { lazy, Suspense, useState, Component, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Building2, GraduationCap } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Form, type Field } from '../components/form';
import { Logo } from '../components/Layout';

const Scene = lazy(() => import('../components/Scene'));

/** WebGL can be unavailable; the page must still work without the decoration. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

const emailField: Field = { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'email' };
const newPassword: Field = { name: 'password', label: 'Password', type: 'password', required: true, autoComplete: 'new-password', hint: 'At least 8 characters with a letter and a number' };

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' | 'reset' }) {
  const { setUser, meta } = useAuth();
  const { token } = useParams();
  const navigate = useNavigate();
  const [role, setRole] = useState<'student' | 'recruiter'>('student');
  const [done, setDone] = useState('');
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  const open = role === 'student' ? meta.studentRegistration : meta.recruiterRegistration;

  const heading = { login: 'Welcome back', register: 'Create your account', forgot: 'Recover your password', reset: 'Choose a new password' }[mode];
  const sub = { login: 'Sign in to the placement portal', register: 'Join this year’s placement season', forgot: 'We’ll send a reset link to your email', reset: 'The link works once and expires after 30 minutes' }[mode];

  const registerFields: Field[] = [
    { name: 'name', label: 'Full name', required: true, autoComplete: 'name' }, emailField, { ...newPassword, full: true },
    ...(role === 'student' ? [
      { name: 'rollNo', label: 'Roll number', required: true, full: true },
      { name: 'department', label: 'Department', type: 'select', options: meta.departments, required: true },
      { name: 'batch', label: 'Graduating year', type: 'number', min: 2000, max: 2100, required: true },
    ] as Field[] : [
      { name: 'companyName', label: 'Company name', required: true }, { name: 'industry', label: 'Industry', required: true },
    ] as Field[]),
  ];

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-line lg:block">
        <div className="absolute inset-0"><Safe><Suspense fallback={null}>{wide && <Scene />}</Suspense></Safe></div>
        <div className="pointer-events-none relative flex h-full flex-col justify-between p-10">
          <Logo />
          <div className="max-w-md">
            <h2 className="text-4xl font-bold leading-tight">Every drive, applicant and offer in one orbit.</h2>
            <p className="mt-3 text-muted">{meta.collegeName || 'Campus placements'} — eligibility checks, interview rounds and placement reports for students, recruiters and the placement office.</p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center p-4 sm:p-8">
        <motion.div key={mode} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="glass w-full max-w-md p-6 sm:p-8">
          <div className="mb-6 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-bold">{heading}</h1>
          <p className="mb-6 mt-1 text-sm text-muted">{sub}</p>

          {mode === 'login' && <>
            <Form columns={false} submitLabel="Sign in" fields={[emailField, { name: 'password', label: 'Password', type: 'password', required: true, autoComplete: 'current-password' }]}
              onSubmit={async (v) => { setUser((await api('/auth/login', 'POST', v)).user); }} />
            <div className="mt-5 flex justify-between gap-3 text-sm"><Link className="text-brand-2 hover:underline" to="/forgot">Forgot password?</Link><Link className="text-brand-2 hover:underline" to="/register">Create account</Link></div>
          </>}

          {mode === 'register' && <>
            <div className="mb-5 grid grid-cols-2 gap-2">
              {([['student', 'Student', GraduationCap], ['recruiter', 'Recruiter', Building2]] as const).map(([value, label, Icon]) => (
                <button key={value} type="button" aria-pressed={role === value} className={`btn ${role === value ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setRole(value)}><Icon size={16} />{label}</button>
              ))}
            </div>
            {open ? <Form key={role} submitLabel="Create account" fields={registerFields} initial={{ batch: new Date().getFullYear() + (new Date().getMonth() >= 5 ? 1 : 0) }}
              onSubmit={async (v) => { setUser((await api('/auth/register', 'POST', { ...v, role })).user); navigate('/'); }} />
              : <p className="text-sm text-muted">Registration is closed. Contact the placement office.</p>}
            <p className="mt-5 text-sm text-muted">Already registered? <Link className="text-brand-2 hover:underline" to="/login">Sign in</Link></p>
          </>}

          {(mode === 'forgot' || mode === 'reset') && <>
            {done ? <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm">{done}</p>
              : mode === 'forgot'
                ? <Form columns={false} submitLabel="Send reset link" fields={[emailField]} onSubmit={async (v) => setDone((await api('/auth/forgot', 'POST', v)).message)} />
                : <Form columns={false} submitLabel="Update password" fields={[{ ...newPassword, label: 'New password' }]} onSubmit={async (v) => setDone((await api('/auth/reset', 'POST', { ...v, token })).message)} />}
            <p className="mt-5 text-sm"><Link className="text-brand-2 hover:underline" to="/login">Back to sign in</Link></p>
          </>}
        </motion.div>
      </div>
    </div>
  );
}
