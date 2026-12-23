import { useEffect, useState } from 'react';
import { ArrowRight, CarFront, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

const roleNames = {
  owner_admin: 'Owner / Admin',
  staff: 'Staff',
  customer: 'Customer',
};

export default function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/auth/me`, { credentials: 'include' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((result) => { if (result?.user) setUser(result.user); })
      .catch(() => {});
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Unable to sign in');
      setUser(result.user);
      setPassword('');
    } catch (requestError) {
      setPassword('');
      setShowPassword(false);
      setError(requestError.message === 'Failed to fetch'
        ? 'Cannot reach the service. Start the API and try again.'
        : requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch(`${API_URL}/api/auth/logout`, { method: 'POST', credentials: 'include' });
    setUser(null);
  }

  return (
    <main className="min-h-screen bg-[#f2f4f0] text-[#18231e]">
      <header className="flex h-[76px] items-center justify-between border-b border-[#dfe5dd] px-6 sm:px-10 lg:px-16">
        <a className="brand flex items-center gap-3" href="#home" aria-label="Wayfare home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#173b32] text-[#d9f36a]">
            <CarFront size={22} strokeWidth={1.8} />
          </span>
          <span className="text-[19px] font-semibold tracking-[-0.3px]">wayfare<span className="text-[#84a93e]">.</span></span>
        </a>
        <div className="hidden items-center gap-2 text-xs font-medium uppercase tracking-[1.4px] text-[#68746b] sm:flex">
          <ShieldCheck size={16} /> Private garage portal
        </div>
      </header>

      <section className="mx-auto grid min-h-[calc(100vh-76px)] max-w-[1440px] grid-cols-1 lg:grid-cols-[1.04fr_0.96fr]">
        <div className="relative hidden overflow-hidden bg-[#173b32] px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between lg:px-16 xl:px-24">
          <div className="absolute inset-0 texture" />
          <div className="relative z-10 max-w-xl animate-rise">
            <p className="mb-7 flex items-center gap-3 text-xs font-semibold uppercase tracking-[2px] text-[#c5df73]">
              <span className="h-px w-8 bg-[#c5df73]" /> One garage, in good hands
            </p>
            <h1 className="display max-w-[580px] text-[54px] leading-[1.04] text-[#f4f3e8] xl:text-[66px]">
              Every journey starts with a little order.
            </h1>
            <p className="mt-7 max-w-[410px] text-[16px] leading-7 text-[#cad4cc]">
              A clearer view of your fleet, your people, and the road ahead.
            </p>
          </div>
          <div className="relative z-10 flex items-end justify-between border-t border-white/15 pt-5 text-xs text-[#b8c5bb]">
            <span>CAR RENTAL MANAGEMENT</span>
            <span>01 / ACCESS</span>
          </div>
          <div className="road-art" aria-hidden="true">
            <div className="road-line" />
            <div className="road-car"><CarFront size={76} strokeWidth={1.05} /></div>
            <span className="road-label">YOUR FLEET, MOVING FORWARD</span>
          </div>
        </div>

        <div className="flex items-center justify-center px-6 py-12 sm:px-12 lg:px-16">
          {user ? (
            <div className="w-full max-w-[410px] animate-rise">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[1.6px] text-[#738071]">Signed in</p>
              <h2 className="display text-4xl">Welcome back.</h2>
              <p className="mt-3 text-sm text-[#69766b]">Your access is verified for this session.</p>
              <div className="mt-9 border-y border-[#d9e0d7] py-5">
                <p className="text-xs uppercase tracking-[1px] text-[#788378]">Account</p>
                <p className="mt-2 font-medium">{user.email}</p>
                <p className="mt-1 text-sm text-[#68746b]">{roleNames[user.role] ?? user.role}</p>
              </div>
              <button onClick={handleLogout} className="mt-7 text-sm font-semibold text-[#355b45] underline decoration-[#9db287] underline-offset-4">
                Sign out
              </button>
              <p className="mt-12 border-l-2 border-[#b8d455] pl-4 text-sm leading-6 text-[#748075]">
                Your role determines which parts of the management system you can access.
              </p>
            </div>
          ) : (
            <div className="w-full max-w-[410px] animate-rise">
              <div className="mb-9 lg:hidden">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#173b32] text-[#d9f36a]">
                  <CarFront size={23} />
                </span>
              </div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[1.7px] text-[#788575]">Secure account access</p>
              <h2 className="display text-[40px] leading-tight sm:text-[44px]">Good to see you.</h2>
              <p className="mt-3 text-[15px] leading-6 text-[#69766b]">Sign in to continue to your Wayfare workspace.</p>

              <form className="mt-9 space-y-5" onSubmit={handleSubmit}>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium">Email address</span>
                  <input
                    autoComplete="username"
                    className="form-input"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium">Password</span>
                  <span className="password-wrap">
                    <KeyRound size={17} className="text-[#829084]" />
                    <input
                      autoComplete="current-password"
                      className="password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                      required
                    />
                    <button className="icon-button" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
                {error && <p role="alert" className="rounded-lg border border-[#eccbc2] bg-[#fff4f0] px-4 py-3 text-sm text-[#9b4134]">{error}</p>}
                <button className="submit-button group" type="submit" disabled={busy}>
                  <span>{busy ? 'Signing in…' : 'Sign in'}</span>
                  <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" />
                </button>
              </form>

              <div className="mt-8 flex items-start gap-3 border-t border-[#d9e0d7] pt-5 text-xs leading-5 text-[#788378]">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#567c50]" />
                <p>Access to financial and customer information is restricted by account role.</p>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}