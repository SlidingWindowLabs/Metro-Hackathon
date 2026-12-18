'use client';

import { useState, useTransition } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { signInAction } from '@/server/actions/auth';

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await signInAction({ email, password, next: nextPath });
      if (res && !res.ok) {
        setError(res.message);
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="animate-panel space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
          <Lock className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Operator sign in
          </h1>
          <p className="text-xs text-slate-500">
            Provisioned team accounts only
          </p>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          data-testid="login-error"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900"
        >
          {error}
        </div>
      ) : null}

      <div>
        <label
          htmlFor="login-email"
          className="block text-sm font-semibold text-slate-900"
        >
          Email
        </label>
        <input
          id="login-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="login-email"
          className="mt-1.5 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900"
        />
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="block text-sm font-semibold text-slate-900"
        >
          Password
        </label>
        <input
          id="login-password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="login-password"
          className="mt-1.5 min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-base text-slate-900"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        data-testid="login-submit"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Signing in...</span>
          </>
        ) : (
          <span>Sign in</span>
        )}
      </button>
    </form>
  );
}
