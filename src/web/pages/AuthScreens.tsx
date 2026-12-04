import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import { api } from '../api';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { errorText } from '../lib';

function AuthFrame({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle: string;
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

export function SetupScreen({ onComplete }: { onComplete: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: api.setup,
    onSuccess: onComplete,
    onError: (reason) => setError(errorText(reason))
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    mutation.mutate({
      token: String(data.get('token') ?? '').trim(),
      displayName: String(data.get('displayName') ?? '').trim(),
      username: String(data.get('username') ?? '').trim(),
      password: String(data.get('password') ?? '')
    });
  };

  return (
    <AuthFrame
      title="Set up Hubblarr"
      subtitle="Paste the setup token from the container logs, then create the owner account."
    >
      <form className="form-stack" onSubmit={submit}>
        <label className="field">
          <span>Setup token</span>
          <input
            name="token"
            type="password"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Token from the container logs"
          />
          <small>
            Set HUBBLARR_SETUP_TOKEN in the stack environment, or find the generated token in the container logs.
            To issue a new one, run npm run setup-token in the container.
          </small>
        </label>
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
              placeholder="owner"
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
        <Button type="submit" variant="primary" loading={mutation.isPending} icon={<KeyRound size={18} />}>
          Create owner account
        </Button>
      </form>
    </AuthFrame>
  );
}

export function LoginScreen({ onComplete }: { onComplete: () => void }) {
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
    <AuthFrame title="Welcome back" subtitle="Sign in to check your queues, library and server health.">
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
