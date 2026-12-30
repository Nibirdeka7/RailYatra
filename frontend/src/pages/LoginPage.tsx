import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { authApi } from '../api/auth.api';
import { BrandMark } from '../components/brand/BrandMark';
import { Button, Input, OtpInput, SegmentedTabs } from '../components/ui';
import { useAuthStore } from '../store/auth.store';
import { toast } from '../store/toast.store';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const signupSchema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(80),
  lastName: z.string().trim().min(1, 'Required').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Minimum 8 characters').max(128),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type SignupFormValues = z.infer<typeof signupSchema>;

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

export function LoginPage() {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [otpStep, setOtpStep] = useState<{ otpSessionId: string; email: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: { pathname?: string; search?: string } } | null)?.from?.pathname ||
    '/';

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const signupForm = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '' },
  });

  const onLogin = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const session = await authApi.login(values);
      setSession(session.user, session.accessToken);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  const onDemoLogin = async () => {
    setServerError(null);
    try {
      const session = await authApi.login({
        email: 'demo@railgenie.local',
        password: 'Demo@123456',
      });
      setSession(session.user, session.accessToken);
      toast.success('Signed in as demo traveler');
      navigate(fromPath, { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Demo login unavailable');
    }
  };

  const onSignup = async (values: SignupFormValues) => {
    setServerError(null);
    try {
      const result = await authApi.sendOtp(values);
      setOtpStep({ otpSessionId: result.otpSessionId, email: values.email });
      setOtpCode('');
      setOtpError(null);
      toast.info('Verification code sent', `Check inbox or dev logs for ${values.email}.`);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to send OTP');
    }
  };

  const onVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpStep) return;
    if (!/^\d{6}$/.test(otpCode)) {
      setOtpError('Enter the 6-digit verification code');
      return;
    }
    setOtpBusy(true);
    setOtpError(null);
    try {
      await authApi.verifyOtp({ otp: otpCode, otpSessionId: otpStep.otpSessionId });
      toast.success('Account created', 'You can now sign in with your credentials.');
      loginForm.setValue('email', otpStep.email);
      setOtpStep(null);
      setTab('login');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Invalid verification code');
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left architectural panel (desktop) */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#0B1220] p-12 text-white">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.08]"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <pattern id="rail-grid" width="56" height="56" patternUnits="userSpaceOnUse">
              <path d="M 56 0 L 0 0 0 56" fill="none" stroke="#FFFFFF" strokeWidth="1" />
              <path d="M 18 0 L 18 56 M 38 0 L 38 56" fill="none" stroke="#60A5FA" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#rail-grid)" />
        </svg>

        <div className="relative flex items-center gap-2.5">
          <BrandMark inverted className="h-7 w-7" />
          <span className="font-display text-base font-semibold tracking-tight">Rail Yatra</span>
        </div>

        <div className="relative max-w-md space-y-3">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white">
            Precision rail booking.
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Segment-aware berth inventory, instant e-tickets, and conversational booking.
          </p>
        </div>

        <div className="relative flex items-center gap-2 font-mono text-[11px] text-[#64748B]">
          <span>NDLS</span>
          <span className="h-px w-8 bg-[#334155]" />
          <span>CNB</span>
          <span className="h-px w-8 bg-[#334155]" />
          <span>HWH</span>
        </div>
      </aside>

      {/* Right clean auth surface */}
      <main className="flex flex-col items-center justify-center px-6 py-12 bg-[#F6F7F9] lg:bg-white">
        <div className="w-full max-w-[380px] space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <Link to="/" className="flex items-center gap-2">
              <BrandMark className="h-6 w-6" />
              <span className="font-display text-sm font-semibold text-[#0B1220]">Rail Yatra</span>
            </Link>
            <Link to="/search" className="text-xs font-medium text-[#475467] hover:text-[#0B1220]">
              Back to search
            </Link>
          </div>

          <div className="surface-card rounded-2xl p-6 sm:p-7 lg:border-0 lg:p-0 space-y-6">
            {otpStep ? (
              <form onSubmit={(e) => void onVerifyOtp(e)} className="space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep(null);
                    setOtpError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475467] hover:text-[#0B1220] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Back
                </button>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold text-[#0B1220]">
                    Verify your email
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Enter the 6-digit code sent to <span className="font-medium text-[#0B1220]">{otpStep.email}</span>
                  </p>
                </div>

                <OtpInput
                  value={otpCode}
                  onChange={(val) => {
                    setOtpCode(val);
                    setOtpError(null);
                  }}
                  disabled={otpBusy}
                  error={otpError ?? undefined}
                />

                <Button type="submit" variant="primary" size="lg" loading={otpBusy} className="w-full">
                  Verify and create account
                </Button>
              </form>
            ) : (
              <>
                <div className="space-y-1">
                  <h2 className="font-display text-2xl font-semibold text-[#0B1220]">
                    {tab === 'login' ? 'Sign in' : 'Create account'}
                  </h2>
                  <p className="text-xs text-[#667085]">
                    {tab === 'login'
                      ? 'Continue to Rail Yatra with your account.'
                      : 'Verify your email with a one-time code to get started.'}
                  </p>
                </div>

                <SegmentedTabs
                  fullWidth
                  value={tab}
                  onChange={(next) => {
                    setTab(next);
                    setServerError(null);
                  }}
                  options={[
                    { value: 'login', label: 'Sign in' },
                    { value: 'signup', label: 'Create account' },
                  ]}
                />

                {serverError && (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs text-[#B91C1C]">
                    {serverError}
                  </div>
                )}

                {tab === 'login' ? (
                  <form
                    onSubmit={(e) => void loginForm.handleSubmit(onLogin)(e)}
                    className="space-y-4"
                    noValidate
                  >
                    <Input
                      id="login-email"
                      label="Email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      error={loginForm.formState.errors.email?.message}
                      {...loginForm.register('email')}
                    />
                    <Input
                      id="login-password"
                      label="Password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      error={loginForm.formState.errors.password?.message}
                      {...loginForm.register('password')}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      loading={loginForm.formState.isSubmitting}
                      className="w-full"
                    >
                      Sign in
                    </Button>
                  </form>
                ) : (
                  <form
                    onSubmit={(e) => void signupForm.handleSubmit(onSignup)(e)}
                    className="space-y-3.5"
                    noValidate
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        id="signup-first-name"
                        label="First name"
                        autoComplete="given-name"
                        placeholder="Aarav"
                        error={signupForm.formState.errors.firstName?.message}
                        {...signupForm.register('firstName')}
                      />
                      <Input
                        id="signup-last-name"
                        label="Last name"
                        autoComplete="family-name"
                        placeholder="Sharma"
                        error={signupForm.formState.errors.lastName?.message}
                        {...signupForm.register('lastName')}
                      />
                    </div>
                    <Input
                      id="signup-email"
                      label="Email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      error={signupForm.formState.errors.email?.message}
                      {...signupForm.register('email')}
                    />
                    <Input
                      id="signup-password"
                      label="Password"
                      type="password"
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      error={signupForm.formState.errors.password?.message}
                      {...signupForm.register('password')}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      loading={signupForm.formState.isSubmitting}
                      className="w-full"
                    >
                      Send verification code
                    </Button>
                  </form>
                )}

                {GOOGLE_CLIENT_ID && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center gap-3 text-[11px] text-[#667085]">
                      <span className="h-px flex-1 bg-[#E3E7ED]" />
                      <span>or</span>
                      <span className="h-px flex-1 bg-[#E3E7ED]" />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      className="w-full"
                      onClick={() =>
                        toast.info(
                          'Google OAuth configured',
                          'Use email sign-in in local mode or wire GSI callback.',
                        )
                      }
                    >
                      Continue with Google
                    </Button>
                  </div>
                )}

                {import.meta.env.DEV && (
                  <div className="border-t border-[#E3E7ED] pt-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />}
                      onClick={() => void onDemoLogin()}
                      className="w-full text-xs text-[#667085]"
                    >
                      Dev demo login (demo@railgenie.local)
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
