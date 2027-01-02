import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Award, Briefcase, Building2, CalendarClock, Download, FileText, Gift, GraduationCap, IndianRupee, Megaphone, Percent, Plus, Send, ShieldCheck, Upload, UserCheck, Users,
} from 'lucide-react';
import { API_URL } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/hooks';
import { ago, date, dateTime, lpa, title } from '../lib/format';
import { Badge, Empty, ErrorState, Loading, PageHeader, Section, Stat, Tilt } from '../components/ui';
import { Bars, Trend } from '../components/charts';

/** Layered 3D panel that greets the user with the one number they care about. */
function Hero({ heading, text, value, label, actions }: { heading: string; text: string; value: string; label: string; actions: { to: string; text: string; icon: typeof Plus }[] }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="glass relative mb-6 overflow-hidden p-5 sm:p-7">
      <div className="absolute inset-0 bg-gradient-to-r from-brand/25 via-transparent to-brand-2/15" />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="min-w-0 max-w-xl">
          <h1 className="text-2xl font-bold sm:text-3xl">{heading}</h1>
          <p className="mt-1.5 text-sm text-muted">{text}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {actions.map((a, i) => <Link key={a.text} to={a.to} className={`btn ${i ? 'btn-ghost' : 'btn-primary'}`}><a.icon size={16} />{a.text}</Link>)}
          </div>
        </div>
        <Tilt className="relative mr-4 hidden h-36 w-52 sm:block">
          <div className="absolute inset-0 translate-x-5 translate-y-4 rotate-6 rounded-2xl border border-line bg-brand-2/15" />
          <div className="absolute inset-0 translate-x-2.5 translate-y-2 rotate-3 rounded-2xl border border-line bg-brand/25" />
          <div className="glass absolute inset-0 flex flex-col items-center justify-center shadow-2xl shadow-brand/30">
            <div className="font-display text-4xl font-bold">{value}</div><div className="mt-1 text-xs text-muted">{label}</div>
          </div>
        </Tilt>
      </div>
    </motion.div>
  );
}

const List = ({ items, empty }: { items: { id: string; to?: string; title: React.ReactNode; detail?: React.ReactNode; right?: React.ReactNode }[]; empty: string }) => (
  items.length ? (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const body = <><div className="min-w-0"><div className="truncate text-sm font-medium">{i.title}</div>{i.detail && <div className="truncate text-xs text-muted">{i.detail}</div>}</div><div className="shrink-0 text-right text-xs text-muted">{i.right}</div></>;
        const cls = 'flex items-center justify-between gap-3 py-2.5';
        return <li key={i.id}>{i.to ? <Link to={i.to} className={`${cls} transition hover:translate-x-1`}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
      })}
    </ul>
  ) : <Empty text={empty} />
);
const more = (to: string) => <Link to={to} className="text-xs font-semibold text-brand-2 hover:underline">View all</Link>;

function CampusCharts({ data }: { data: any }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Section title="Applications and offers, last 6 months"><Trend data={data.trend} x="month" series={[{ key: 'applications', label: 'Applications' }, { key: 'offers', label: 'Offers' }]} /></Section>
      <Section title="Placement by department"><Bars data={data.departments} x="department" series={[{ key: 'total', label: 'Students' }, { key: 'placed', label: 'Placed' }]} /></Section>
      <Section title="Application status"><Bars horizontal data={data.statusBreakdown.map((s: any) => ({ ...s, status: title(s.status) }))} x="status" series={[{ key: 'count', label: 'Applications' }]} /></Section>
      <Section title="Top hiring companies"><Bars horizontal data={data.byCompany} x="company" series={[{ key: 'hires', label: 'Confirmed hires' }]} /></Section>
    </div>
  );
}

export function Dashboard() {
  const { user, isStaff } = useAuth();
  const { data, error, loading, reload } = useFetch('/dashboard');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const s = data.summary;
  const role = user!.role;
  const name = user!.name.replace(/^Dr\.\s*/, '').split(' ')[0];

  const upcoming = (
    <Section title="Upcoming drives" action={more('/drives')}>
      <List empty="No upcoming drives" items={data.upcomingDrives.map((d: any) => ({ id: d._id, to: `/drives/${d._id}`, title: d.title, detail: `${d.company?.name} · ${lpa(d.ctc)}`, right: date(d.driveDate) }))} />
    </Section>
  );
  const news = (
    <Section title="Announcements" action={more('/announcements')}>
      <List empty="No announcements" items={data.announcements.map((a: any) => ({ id: a._id, to: '/announcements', title: a.title, detail: a.body, right: ago(a.createdAt) }))} />
    </Section>
  );
  const notes = (
    <Section title="Notifications" action={more('/notifications')}>
      <List empty="You’re all caught up" items={data.notifications.map((n: any) => ({ id: n._id, to: n.link || '/notifications', title: n.title, detail: n.body, right: ago(n.createdAt) }))} />
    </Section>
  );
  const activity = (
    <Section title="Recent activity">
      <List empty="Nothing yet" items={data.activity.map((a: any) => ({ id: a.id, to: a.link, title: a.text, detail: a.detail, right: ago(a.at) }))} />
    </Section>
  );

  if (isStaff) {
    return (
      <>
        <Hero heading={`Hello, ${name}`} value={`${s.placementRate}%`} label="students placed"
          text={`${data.pending.drives} posting(s), ${data.pending.companies} company(ies) and ${data.pending.students} student profile(s) are waiting for review.`}
          actions={[{ to: '/drives?status=pending', text: 'Review postings', icon: Briefcase }, { to: '/students?verified=false', text: 'Verify students', icon: ShieldCheck },
            { to: '/announcements', text: 'Announce', icon: Megaphone }, role === 'admin' ? { to: '/users', text: 'Manage users', icon: Users } : { to: '/reports', text: 'Reports', icon: Download }]} />
        <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat index={0} label="Students" value={s.students} icon={GraduationCap} hint={`${s.placed} placed`} />
          <Stat index={1} label="Approved companies" value={s.companies} icon={Building2} />
          <Stat index={2} label="Applications" value={s.applications} icon={FileText} hint={`${s.offers} offers made`} />
          <Stat index={3} label="Highest package" value={s.highestCtc} prefix="₹" suffix="L" icon={IndianRupee} hint={`Average ₹${s.averageCtc}L`} />
        </div>
        <CampusCharts data={data} />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">{upcoming}{activity}{notes}{news}</div>
      </>
    );
  }

  const student = role === 'student';
  const p = data.profile;
  return (
    <>
      <Hero heading={`Hello, ${name}`}
        text={student ? (p.placed ? 'Congratulations, your placement is confirmed.' : !p.verified ? 'Complete your profile and resume so the placement office can verify you.' : 'Keep an eye on deadlines and upcoming interview rounds.')
          : `${data.company?.name} · ${data.company?.status === 'approved' ? 'Approved recruiter' : 'Awaiting placement office approval'}`}
        value={student ? `${p.completion}%` : String(s.applicants)} label={student ? 'profile complete' : 'active applicants'}
        actions={student
          ? [{ to: '/drives?eligible=true', text: 'Find drives', icon: Briefcase }, { to: '/profile', text: p.resumes ? 'Update profile' : 'Upload resume', icon: Upload }, { to: '/applications', text: 'Track applications', icon: Send }]
          : [{ to: '/drives?new=1', text: 'Post a job', icon: Plus }, { to: '/applications?status=applied', text: 'Review applicants', icon: UserCheck }, { to: '/company', text: 'Company profile', icon: Building2 }]} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {student ? <>
          <Stat index={0} label="Open drives" value={s.openDrives} icon={Briefcase} />
          <Stat index={1} label="My applications" value={s.applications} icon={FileText} />
          <Stat index={2} label="Upcoming interviews" value={s.interviews} icon={CalendarClock} />
          <Stat index={3} label="Offers" value={s.offers} icon={Gift} hint={p.placed ? 'Placement confirmed' : `CGPA ${p.cgpa} · ${p.backlogs} backlog(s)`} />
        </> : <>
          <Stat index={0} label="Open postings" value={s.openDrives} icon={Briefcase} />
          <Stat index={1} label="Applicants" value={s.applicants} icon={Users} />
          <Stat index={2} label="In selection" value={s.shortlisted} icon={Percent} />
          <Stat index={3} label="Accepted offers" value={s.hires} icon={Award} />
        </>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Application status">
          <Bars horizontal data={data.statusBreakdown.map((x: any) => ({ ...x, status: title(x.status) }))} x="status" series={[{ key: 'count', label: 'Applications' }]} />
        </Section>
        <Section title="Activity, last 6 months"><Trend data={data.trend} x="month" series={[{ key: 'applications', label: 'Applications' }, { key: 'offers', label: 'Offers' }]} /></Section>
        <Section title="Scheduled interviews" action={more('/interviews')}>
          <List empty="No interviews scheduled" items={data.interviews.map((i: any) => ({ id: i._id, to: `/applications/${i.application}`, title: student ? i.drive?.title : i.student?.name, detail: `${title(i.round)} · ${i.venue}`, right: dateTime(i.scheduledAt) }))} />
        </Section>
        {upcoming}{activity}{notes}{news}
      </div>
    </>
  );
}

export function Reports() {
  const { data, error, loading, reload } = useFetch('/reports');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (loading && !data) return <Loading />;
  const s = data.summary;
  return (
    <>
      <PageHeader title="Reports" subtitle="Placement statistics from confirmed offers"
        actions={<>
          <a className="btn btn-ghost" href={`${API_URL}/reports/export/students`}><Download size={15} />Students CSV</a>
          <a className="btn btn-primary" href={`${API_URL}/reports/export/placements`}><Download size={15} />Placements CSV</a>
        </>} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat index={0} label="Placement rate" value={s.placementRate} suffix="%" icon={Percent} />
        <Stat index={1} label="Highest package" value={s.highestCtc} prefix="₹" suffix="L" icon={Award} />
        <Stat index={2} label="Average package" value={s.averageCtc} prefix="₹" suffix="L" icon={IndianRupee} />
        <Stat index={3} label="Median package" value={s.medianCtc} prefix="₹" suffix="L" icon={IndianRupee} />
      </div>
      <CampusCharts data={data} />
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Section title="Package distribution (LPA)"><Bars data={data.ctcBands} x="band" series={[{ key: 'count', label: 'Placements' }]} /></Section>
        <Section title="Department table">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-2">Department</th><th>Students</th><th>Placed</th><th>Rate</th></tr></thead>
            <tbody>{data.departments.map((d: any) => <tr key={d.department} className="border-t border-line"><td className="py-2">{d.department}</td><td>{d.total}</td><td>{d.placed}</td><td><Badge value={`${d.rate}%`} /></td></tr>)}</tbody>
          </table></div>
        </Section>
      </div>
    </>
  );
}
