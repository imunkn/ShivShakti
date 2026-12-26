import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, Mail, ShieldCheck, ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { api, getApiError } from '../services/api';
import { BrandLogo } from '../components/BrandLogo';

export default function LoginPage() {
  const { login, setupAdmin, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'forgot' | 'setup' | 'reset'
  const [needsSetup, setNeedsSetup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Setup / Forgot / Reset
  const [name, setName] = useState('');
  const [username, setUsername] = useState('admin');
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (isAuthenticated) navigate('/dashboard', { replace: true });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    api
      .get('/auth/setup-status')
      .then((res) => {
        if (res.data?.data?.needsSetup) {
          setNeedsSetup(true);
          setMode('setup');
        }
      })
      .catch(() => {
        // Ignore if DB not yet connected
      });
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login({ identifier, password, rememberMe });
      toast.success('Welcome back to SHIVSHAKTI ENTERPRISE');
      navigate('/dashboard');
    } catch (err) {
      toast.error(getApiError(err, 'Invalid username/email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await setupAdmin({ name, username, email, password });
      toast.success('Admin account created! Welcome to SHIVSHAKTI ENTERPRISE.');
      navigate('/dashboard');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      toast.success(res.data?.message || 'Reset request processed.');
      setMode('reset');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/auth/reset-password', { token: resetToken, password: newPassword });
      toast.success(res.data?.message || 'Password updated.');
      setMode('login');
      setPassword('');
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F7F9FC]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[46%] bg-[#0F2C59] text-white flex-col justify-between p-12 relative overflow-hidden">
        <div className="relative z-10">
          <BrandLogo light />
          <div className="mt-14 max-w-md">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-orange-200 border border-white/15 mb-5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Internal Accounting &amp; Material Trading System
            </div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight">
              SHIVSHAKTI ENTERPRISE
            </h1>
            <p className="mt-3 text-slate-300 text-sm leading-relaxed">
              Precision daily challan tracking, automatic supplier-linked purchases, GST-compliant monthly billing, and real-time company &amp; supplier ledgers.
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-3 text-xs">
          {[
            'Sand (Reti) & Kapchi Supply',
            'Linked Purchase Automation',
            'GST Inclusive & Exclusive',
            'Monthly Billing & Ledgers',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-[#F26419] shrink-0" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        <div className="relative z-10 text-[11px] text-slate-400">
          © {new Date().getFullYear()} SHIVSHAKTI ENTERPRISE. Authorized internal access only.
        </div>

        {/* Subtle geometric accent */}
        <div className="absolute -bottom-24 -right-24 w-80 h-80 rounded-full border-[40px] border-white/5 pointer-events-none" />
      </div>

      {/* Right Auth Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8 flex justify-center">
            <BrandLogo light={false} />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-7 sm:p-8">
            {mode === 'login' && (
              <>
                <div className="mb-6">
                  <h2 className="text-xl font-bold text-[#0F172A]">Sign in to your account</h2>
                  <p className="text-xs text-[#64748B] mt-1">Enter your credentials to access the accounting portal.</p>
                </div>
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="label-text">Username or Email</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        autoFocus
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="admin or admin@company.com"
                        className="input-field pl-9"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label-text">Password</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="input-field pl-9 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <label className="flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-slate-300 text-[#0F2C59] focus:ring-[#0F2C59]"
                      />
                      Remember me
                    </label>
                    <button
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-[#0F2C59] hover:text-[#F26419] font-medium"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Sign In
                  </button>
                </form>

                {needsSetup && (
                  <p className="text-xs text-center text-slate-500 mt-4">
                    First time here?{' '}
                    <button type="button" onClick={() => setMode('setup')} className="text-[#F26419] font-semibold">
                      Create initial admin account
                    </button>
                  </p>
                )}
              </>
            )}

            {mode === 'setup' && (
              <>
                <div className="mb-5">
                  <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-[#F26419] bg-orange-50 px-2 py-0.5 rounded mb-2">
                    First-Time Setup
                  </span>
                  <h2 className="text-xl font-bold text-[#0F172A]">Create Admin Account</h2>
                  <p className="text-xs text-[#64748B] mt-1">No users exist yet. Create your primary administrator login.</p>
                </div>
                <form onSubmit={handleSetup} className="space-y-3.5">
                  <div>
                    <label className="label-text">Full Name</label>
                    <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="input-field" placeholder="e.g. Rajesh Joshi" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label-text">Username</label>
                      <input type="text" required value={username} onChange={(e) => setUsername(e.target.value)} className="input-field" />
                    </div>
                    <div>
                      <label className="label-text">Role</label>
                      <input type="text" disabled value="Administrator" className="input-field bg-slate-100 text-slate-500" />
                    </div>
                  </div>
                  <div>
                    <label className="label-text">Email Address</label>
                    <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="admin@shivshaktienterprise.com" />
                  </div>
                  <div>
                    <label className="label-text">Password (min 8 characters)</label>
                    <input type={showPassword ? 'text' : 'password'} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="input-field" placeholder="Strong password" />
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Create Admin &amp; Continue
                  </button>
                  <button type="button" onClick={() => setMode('login')} className="btn-secondary w-full text-xs">
                    Already have an account? Sign In
                  </button>
                </form>
              </>
            )}

            {mode === 'forgot' && (
              <>
                <button type="button" onClick={() => setMode('login')} className="flex items-center gap-1 text-xs text-slate-500 hover:text-[#0F2C59] mb-4">
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </button>
                <h2 className="text-xl font-bold text-[#0F172A]">Forgot Password</h2>
                <p className="text-xs text-[#64748B] mt-1 mb-5">Enter your registered email to generate a password reset token.</p>
                <form onSubmit={handleForgot} className="space-y-4">
                  <div>
                    <label className="label-text">Email Address</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field pl-9" placeholder="admin@shivshaktienterprise.com" />
                    </div>
                  </div>
                  <button type="submit" disabled={submitting} className="btn-navy w-full py-2.5">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Request Reset Token
                  </button>
                </form>
              </>
            )}

            {mode === 'reset' && (
              <>
                <button type="button" onClick={() => setMode('login')} className="flex items-center gap-1 text-xs text-slate-500 hover:text-[#0F2C59] mb-4">
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
                </button>
                <h2 className="text-xl font-bold text-[#0F172A]">Reset Password</h2>
                <p className="text-xs text-[#64748B] mt-1 mb-5">Paste your reset token and choose a new password.</p>
                <form onSubmit={handleReset} className="space-y-4">
                  <div>
                    <label className="label-text">Reset Token</label>
                    <input type="text" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} className="input-field" />
                  </div>
                  <div>
                    <label className="label-text">New Password</label>
                    <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-field" />
                  </div>
                  <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Update Password
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
