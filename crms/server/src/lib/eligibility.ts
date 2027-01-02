export interface EligibilityStudent { cgpa: number; backlogs: number; department: string; batch: number; skills: string[]; placed: boolean; verified: boolean }
export interface EligibilityDrive { minCgpa: number; maxBacklogs: number; departments: string[]; skills: string[]; batch: number }
export interface Policy { onePlacementPolicy: boolean; requireVerifiedProfile: boolean }
export interface Check { label: string; ok: boolean; detail: string }

export function checkEligibility(s: EligibilityStudent, d: EligibilityDrive, p: Policy) {
  const have = new Set(s.skills.map((x) => x.trim().toLowerCase()));
  const missing = d.skills.filter((x) => !have.has(x.trim().toLowerCase()));
  const checks: Check[] = [
    { label: 'CGPA', ok: s.cgpa >= d.minCgpa, detail: `${s.cgpa.toFixed(2)} (minimum ${d.minCgpa})` },
    { label: 'Backlogs', ok: s.backlogs <= d.maxBacklogs, detail: `${s.backlogs} (maximum ${d.maxBacklogs})` },
    { label: 'Department', ok: !d.departments.length || d.departments.includes(s.department), detail: `${s.department} (allowed: ${d.departments.join(', ') || 'all'})` },
    { label: 'Batch', ok: s.batch === d.batch, detail: `${s.batch} (drive is for ${d.batch})` },
    { label: 'Skills', ok: missing.length === 0, detail: missing.length ? `Missing: ${missing.join(', ')}` : 'All required skills met' },
  ];
  if (p.requireVerifiedProfile) checks.push({ label: 'Verification', ok: s.verified, detail: s.verified ? 'Profile verified' : 'Awaiting placement office verification' });
  if (p.onePlacementPolicy) checks.push({ label: 'Placement policy', ok: !s.placed, detail: s.placed ? 'Already placed' : 'Not yet placed' });
  return { eligible: checks.every((c) => c.ok), checks };
}
