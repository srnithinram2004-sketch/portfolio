import { lazy, Suspense, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, type Role } from './lib/auth';
import { Layout } from './components/Layout';
import { Empty, Loading } from './components/ui';
import { AuthPage } from './pages/auth';

const page = <T extends string>(load: () => Promise<Record<T, React.ComponentType>>, name: T) => lazy(() => load().then((m) => ({ default: m[name] })));
const Dashboard = page(() => import('./pages/dashboard'), 'Dashboard');
const Reports = page(() => import('./pages/dashboard'), 'Reports');
const Drives = page(() => import('./pages/drives'), 'Drives');
const DriveDetail = page(() => import('./pages/drives'), 'DriveDetail');
const Applications = page(() => import('./pages/pipeline'), 'Applications');
const ApplicationDetail = page(() => import('./pages/pipeline'), 'ApplicationDetail');
const Interviews = page(() => import('./pages/pipeline'), 'Interviews');
const Offers = page(() => import('./pages/pipeline'), 'Offers');
const Students = page(() => import('./pages/people'), 'Students');
const StudentDetail = page(() => import('./pages/people'), 'StudentDetail');
const Profile = page(() => import('./pages/people'), 'Profile');
const Companies = page(() => import('./pages/people'), 'Companies');
const CompanyProfile = page(() => import('./pages/people'), 'CompanyProfile');
const Announcements = page(() => import('./pages/system'), 'Announcements');
const Notifications = page(() => import('./pages/system'), 'Notifications');
const Users = page(() => import('./pages/system'), 'Users');
const AuditLog = page(() => import('./pages/system'), 'AuditLog');
const SettingsPage = page(() => import('./pages/system'), 'SettingsPage');
const Account = page(() => import('./pages/system'), 'Account');

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (roles && !roles.includes(user!.role)) return <div className="glass"><Empty text="You don’t have access to this page."><Link className="btn btn-ghost" to="/">Back to dashboard</Link></Empty></div>;
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

export function App() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="p-8"><Loading /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/forgot" element={<AuthPage mode="forgot" />} />
        <Route path="/reset/:token" element={<AuthPage mode="reset" />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }
  const staff: Role[] = ['admin', 'officer'];
  const from = (location.state as { from?: string } | null)?.from;
  const route = (path: string, element: ReactNode, roles?: Role[]) => <Route path={path} element={<Guard roles={roles}>{element}</Guard>} />;
  return (
    <Routes>
      {['/login', '/register', '/forgot'].map((p) => <Route key={p} path={p} element={<Navigate to={from ?? '/'} replace />} />)}
      <Route element={<Layout />}>
        {route('/', <Dashboard />)}
        {route('/drives', <Drives />)}
        {route('/drives/:id', <DriveDetail />)}
        {route('/applications', <Applications />)}
        {route('/applications/:id', <ApplicationDetail />)}
        {route('/interviews', <Interviews />)}
        {route('/offers', <Offers />)}
        {route('/announcements', <Announcements />)}
        {route('/notifications', <Notifications />)}
        {route('/account', <Account />)}
        {route('/students', <Students />, staff)}
        {route('/students/:id', <StudentDetail />, staff)}
        {route('/companies', <Companies />, staff)}
        {route('/company', <CompanyProfile />, ['recruiter'])}
        {route('/profile', <Profile />, ['student'])}
        {route('/reports', <Reports />, staff)}
        {route('/users', <Users />, ['admin'])}
        {route('/audit', <AuditLog />, ['admin'])}
        {route('/settings', <SettingsPage />, ['admin'])}
        <Route path="/reset/:token" element={<Navigate to="/account" replace />} />
        <Route path="*" element={<div className="glass"><Empty text="That page doesn’t exist."><Link className="btn btn-ghost" to="/">Back to dashboard</Link></Empty></div>} />
      </Route>
    </Routes>
  );
}
