import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, ShieldCheck, UserPlus, WifiOff } from 'lucide-react';
import { api } from '../api';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { errorText } from '../lib';

function AuthFrame({
  title,
  subtitle,
  onBack,
  children
}: {
  title: string;
  subtitle: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <div className="auth-orb auth-orb-one" aria-hidden="true" />
      <div className="auth-orb auth-orb-two" aria-hidden="true" />
      <div className="auth-inner">
        <div className="auth-brand">
          <Logo size={58} />
          <span>Hubblarr</span>
        </div>
        {onBack ? (
          <button type="button" className="text-link auth-back" onClick={onBack}>
            ← Back to home
          </button>
        ) : null}
        <div className="auth-copy">
          <p className="eyebrow">Your media stack</p>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="auth-card">{children}</div>
        <p className="auth-foot">
          <ShieldCheck size={15} aria-hidden="true" /> Runs on your server. Credentials stay in your stack.
        </p>
      </div>
    </div>
  );
}

export function RegisterScreen({
  onComplete,
  onSignIn,
  onBack
}: {
  onComplete: () => void;
  onSignIn: () => void;
  onBack: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: api.register,
    onSuccess: onComplete,
    onError: (reason) => setError(errorText(reason))
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    mutation.mutate({
      displayName: String(data.get('displayName') ?? '').trim(),
      username: String(data.get('username') ?? '').trim(),
      password: String(data.get('password') ?? '')
    });
  };

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Sign up to use the services shared by this Hubblarr household."
      onBack={onBack}
    >
      <form className="form-stack" onSubmit={submit}>
        <div className="field-row">
          <label className="field">
            <span>Your name</span>
            <input name="displayName" required autoComplete="name" placeholder="Giray" />
          </label>
          <label className="field">
            <span>Username</span>
            <input
              name="username"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="yourname"
            />
          </label>
        </div>
        <label className="field">
          <span>Password</span>
          <input
            name="password"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            placeholder="At least 10 characters"
          />
          <small>Use at least 10 characters. Hubblarr stores only a salted hash.</small>
        </label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <Button type="submit" variant="primary" loading={mutation.isPending} icon={<UserPlus size={18} />}>
          Create account
        </Button>
        <p className="auth-switch">
          Already have an account? <button type="button" className="text-link" onClick={onSignIn}>Sign in</button>
        </p>
      </form>
    </AuthFrame>
  );
}

export function LoginScreen({
  onComplete,
  onCreateAccount,
  onBack
}: {
  onComplete: () => void;
  onCreateAccount: () => void;
  onBack: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: api.login,
    onSuccess: onComplete,
    onError: (reason) => setError(errorText(reason))
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    mutation.mutate({
      username: String(data.get('username') ?? '').trim(),
      password: String(data.get('password') ?? '')
    });
  };

  return (
    <AuthFrame
      title="Welcome back"
      subtitle="Sign in to check your queues, library and server health."
      onBack={onBack}
    >
      <form className="form-stack" onSubmit={submit}>
        <label className="field">
          <span>Username</span>
          <input
            name="username"
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="owner"
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" required autoComplete="current-password" placeholder="Your password" />
        </label>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <Button type="submit" variant="primary" loading={mutation.isPending} icon={<ArrowRight size={18} />}>
          Sign in
        </Button>
        <p className="auth-switch">
          New here? <button type="button" className="text-link" onClick={onCreateAccount}>Create an account</button>
        </p>
      </form>
    </AuthFrame>
  );
}

export function AuthUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <AuthFrame title="Can't reach Hubblarr" subtitle="Check that the gateway is running and try again.">
      <div className="auth-unavailable">
        <WifiOff size={30} aria-hidden="true" />
        <p>The app could not load your session.</p>
        <Button variant="primary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </AuthFrame>
  );
}
