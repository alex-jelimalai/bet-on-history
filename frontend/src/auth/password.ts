/* Live feedback under the password field, mirroring the server's rules so
   the checklist and the server agree. The server still decides. */
const COMMON = ['password', 'password1', 'password123', '123456789012', 'qwertyuiop', 'letmein123',
  'iloveyou123', 'football123', 'soccer12345', 'welcome12345', 'admin1234567', 'passw0rd1234',
  'bettingwin123', 'qwerty123456', 'abc123456789'];

export const normEmail = (e: string) => String(e || '').trim().toLowerCase();
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export interface Rule { id: string; label: string; ok: boolean }

export function passwordRules(pw: string, email: string): Rule[] {
  const handle = normEmail(email).split('@')[0];
  return [
    { id: 'length', label: 'At least 12 characters', ok: pw.length >= 12 && pw.length <= 128 },
    { id: 'common', label: 'Not a common password', ok: pw.length > 0 && !COMMON.includes(pw.toLowerCase()) },
    { id: 'email', label: 'Does not contain your email name', ok: pw.length > 0 && !(handle.length >= 4 && pw.toLowerCase().includes(handle)) }
  ];
}

export function strength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: '' };
  let kinds = 0;
  if (/[a-z]/.test(pw)) kinds++;
  if (/[A-Z]/.test(pw)) kinds++;
  if (/[0-9]/.test(pw)) kinds++;
  if (/[^A-Za-z0-9]/.test(pw)) kinds++;
  let score = pw.length < 8 ? 1 : pw.length < 12 ? 1 + (kinds >= 3 ? 1 : 0) : pw.length < 16 ? 2 + (kinds >= 3 ? 1 : 0) : 3 + (kinds >= 2 ? 1 : 0);
  if (COMMON.includes(pw.toLowerCase())) score = 1;
  score = Math.max(1, Math.min(4, score));
  return { score, label: ['', 'Weak', 'Fair', 'Good', 'Strong'][score] };
}

export interface RegForm { name: string; email: string; password: string; confirm: string; adult: boolean; terms: boolean }

export function validateRegistration(f: RegForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = f.name.trim();
  const email = normEmail(f.email);
  if (name.length < 2 || name.length > 60) errors.name = 'Enter your name, 2 to 60 characters.';
  if (!validEmail(email)) errors.email = 'Enter a valid email address.';
  const failed = passwordRules(f.password, email).filter((r) => !r.ok);
  if (failed.length) errors.password = failed[0].label + ' is required.';
  if (f.confirm !== f.password) errors.confirm = 'The passwords do not match.';
  if (!f.adult) errors.adult = 'You need to confirm you are 18 or older.';
  if (!f.terms) errors.terms = 'Please confirm you understand this is a demo.';
  return errors;
}
