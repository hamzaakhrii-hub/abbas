import { useState } from 'react';
import { LuEye, LuEyeOff, LuLock, LuLogIn, LuUser, LuGraduationCap, LuShieldCheck, LuUsers, LuBookOpen } from 'react-icons/lu';
import { Link, navigate, useLocation } from '../../lib/router';
import { homeFor, useAuth } from '../../lib/auth';
import { Alert, Button, cx } from '../../components/ui';
import { Logo } from '../../components/brand';
import { useSite } from './PublicLayout';

const DEMO = [
  { role: 'Admin', u: 'admin', p: 'Admin@2026', icon: LuShieldCheck },
  { role: 'Teacher', u: 'teacher', p: 'Teacher@2026', icon: LuBookOpen },
  { role: 'Student', u: 'student', p: 'Student@2026', icon: LuGraduationCap },
  { role: 'Parent', u: 'parent', p: 'Parent@2026', icon: LuUsers },
];

export function LoginPage() {
  const { login } = useAuth();
  const { site } = useSite();
  const { search } = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError('Enter your username and password.'); return; }
    setBusy(true); setError('');
    try {
      const u = await login(username.trim(), password);
      const next = search.get('next');
      navigate(next && (next.startsWith(`/${u.role}`) || next.startsWith('/challan/')) ? next : homeFor(u.role), { replace: true });
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden bg-navy p-12 text-white lg:flex lg:flex-col">
        <Link to="/"><Logo light /></Link>
        <div className="mt-auto">
          <h1 className="font-display text-4xl leading-tight font-bold">School portal</h1>
          <p className="mt-4 max-w-md text-slate-300">Students, parents and staff can sign in here to see attendance, results, homework, fees and school notices.</p>
        </div>
      </div>
      <div className="flex flex-col justify-center px-5 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="lg:hidden"><Link to="/"><Logo /></Link></div>
          <h2 className="mt-8 font-display text-3xl font-bold text-navy lg:mt-0">Sign in</h2>
          <p className="mt-1 text-slate-500">Use the username and password given to you by the school.</p>
          {search.get('expired') && <div className="mt-4"><Alert tone="amber">Your session has ended. Please sign in again.</Alert></div>}
          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            <div>
              <label htmlFor="username" className="label">Username or email</label>
              <div className="relative"><LuUser className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" /><input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="input pl-10" /></div>
            </div>
            <div>
              <label htmlFor="password" className="label">Password</label>
              <div className="relative">
                <LuLock className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
                <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="input pr-11 pl-10" />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-brand">{show ? <LuEyeOff /> : <LuEye />}</button>
              </div>
            </div>
            {error && <Alert tone="red">{error}</Alert>}
            <Button type="submit" size="lg" className="w-full" loading={busy} icon={LuLogIn}>Sign in</Button>
            <p className="text-center text-xs text-slate-500">Forgot your password? Please ask the school office to reset it.</p>
          </form>
          {site?.demo && <div className="mt-10 rounded-lg border border-dashed border-slate-300 bg-white p-4">
            <p className="text-xs font-semibold text-slate-500">Demo accounts (sample data)</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO.map((d) => (
                <button key={d.u} type="button" onClick={() => { setUsername(d.u); setPassword(d.p); setError(''); }}
                  className={cx('flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors hover:border-brand', username === d.u ? 'border-brand bg-mist' : 'border-slate-200')}>
                  <d.icon className="text-brand" /><span><span className="block font-medium">{d.role}</span><span className="font-mono text-xs text-slate-500">{d.u}</span></span>
                </button>
              ))}
            </div>
          </div>}
          <p className="mt-6 text-center text-sm"><Link to="/" className="text-brand hover:underline">← Back to website</Link></p>
        </div>
      </div>
    </div>
  );
}
