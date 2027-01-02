import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3, Bell, Briefcase, Building2, CalendarClock, FileText, Gift, GraduationCap, LayoutDashboard, LogOut,
  Megaphone, Menu, Orbit, ScrollText, Settings, UserCog, UserRound, X,
} from 'lucide-react';
import { useAuth, type Role } from '../lib/auth';
import { api } from '../lib/api';
import { title } from '../lib/format';

const STAFF: Role[] = ['admin', 'officer'];
const ALL: Role[] = [...STAFF, 'student', 'recruiter'];
export const NAV = [
  { to: '/', label: () => 'Dashboard', icon: LayoutDashboard, roles: ALL },
  { to: '/students', label: () => 'Students', icon: GraduationCap, roles: STAFF },
  { to: '/companies', label: () => 'Companies', icon: Building2, roles: STAFF },
  { to: '/company', label: () => 'Company profile', icon: Building2, roles: ['recruiter'] as Role[] },
  { to: '/drives', label: (r: Role) => (r === 'recruiter' ? 'Job postings' : 'Drives'), icon: Briefcase, roles: ALL },
  { to: '/applications', label: (r: Role) => (r === 'recruiter' ? 'Applicants' : r === 'student' ? 'My applications' : 'Applications'), icon: FileText, roles: ALL },
  { to: '/interviews', label: () => 'Interviews', icon: CalendarClock, roles: ALL },
  { to: '/offers', label: () => 'Offers', icon: Gift, roles: ALL },
  { to: '/announcements', label: () => 'Announcements', icon: Megaphone, roles: ALL },
  { to: '/profile', label: () => 'My profile', icon: UserRound, roles: ['student'] as Role[] },
  { to: '/reports', label: () => 'Reports', icon: BarChart3, roles: STAFF },
  { to: '/users', label: () => 'Users', icon: UserCog, roles: ['admin'] as Role[] },
  { to: '/audit', label: () => 'Audit log', icon: ScrollText, roles: ['admin'] as Role[] },
  { to: '/settings', label: () => 'Settings', icon: Settings, roles: ['admin'] as Role[] },
];

export const Logo = () => (
  <span className="flex items-center gap-2.5 font-display text-lg font-bold">
    <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-2 shadow-lg shadow-brand/40"><Orbit size={20} /></span>CampusOrbit
  </span>
);

export function Layout() {
  const { user, meta, logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const role = user!.role;

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const load = () => api('/notifications?limit=1').then((d) => setUnread(d.unread)).catch(() => {});
    load();
    const timer = setInterval(load, 30_000);
    window.addEventListener('crms:notifications', load);
    return () => { clearInterval(timer); window.removeEventListener('crms:notifications', load); };
  }, [pathname]);

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto" aria-label="Main">
      {NAV.filter((n) => n.roles.includes(role)).map((n) => (
        <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${isActive ? 'bg-gradient-to-r from-brand/35 to-brand/5 text-white shadow-[inset_3px_0_0_#6d5efc]' : 'text-muted hover:translate-x-0.5 hover:bg-white/5 hover:text-white'}`}>
          <n.icon size={18} />{n.label(role)}
        </NavLink>
      ))}
    </nav>
  );
  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link to="/"><Logo /></Link>
      {nav}
      <div className="rounded-2xl border border-line bg-white/5 p-3">
        <Link to="/account" className="block min-w-0 hover:text-brand-2">
          <div className="truncate text-sm font-semibold">{user!.name}</div>
          <div className="truncate text-xs text-muted">{title(role === 'officer' ? 'placement officer' : role)} · Account</div>
        </Link>
        <button className="btn btn-ghost btn-sm mt-2.5 w-full" onClick={logout}><LogOut size={14} />Sign out</button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-ink/70 backdrop-blur-xl lg:block">{sidebar}</aside>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-40 bg-black/60 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.aside className="h-full w-72 max-w-[85%] border-r border-line bg-ink" initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: 'tween', duration: 0.22 }} onClick={(e) => e.stopPropagation()}>
              <button className="btn btn-ghost btn-sm absolute right-3 top-4" onClick={() => setOpen(false)} aria-label="Close menu"><X size={15} /></button>
              {sidebar}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-ink/70 px-4 py-3 backdrop-blur-xl sm:px-8">
        <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
        <span className="min-w-0 flex-1 truncate text-sm text-muted">{meta.collegeName}</span>
        <Link to="/notifications" className="btn btn-ghost btn-sm relative" aria-label={`Notifications, ${unread} unread`}>
          <Bell size={17} />
          {unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-brand px-1 text-center text-[11px] leading-5 text-white">{unread > 99 ? '99+' : unread}</span>}
        </Link>
      </header>
      <motion.main key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mx-auto max-w-7xl p-4 sm:p-8">
        <Outlet />
      </motion.main>
    </div>
  );
}
