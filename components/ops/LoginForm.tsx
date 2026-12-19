'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Wrench,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signInAction } from '@/server/actions/auth';

const DEMO_EMAIL = 'ops@missingpart.in';
const DEMO_PASSWORD = 'ops12345';

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleFillDemo() {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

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
    <div className="animate-panel grid min-h-screen w-full lg:grid-cols-2">
      <div className="flex flex-col justify-between bg-[#0F172A] p-8 text-white sm:p-12 lg:p-16">
        <div className="max-w-md">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white">
              <Wrench className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">
              Missing Part Ops
            </span>
          </div>

          <h1 className="mt-12 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Concierge Dispatch Console
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            Coordinate urgent spare-part sourcing, supplier stock confirmations,
            and runner pickups across Pune MIDC.
          </p>
        </div>

        <ul className="mt-10 max-w-md space-y-3 border-t border-slate-800 pt-8 text-sm text-slate-300">
          <li className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>Live request triage and SLA alerts</span>
          </li>
          <li className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>Verified dealer directory and WhatsApp links</span>
          </li>
          <li className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>Runner assignment and delivery tracking</span>
          </li>
        </ul>
      </div>

      <div className="flex flex-col justify-center bg-raised p-8 sm:p-12 lg:p-16">
        <div className="mx-auto w-full max-w-[400px]">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to home</span>
          </Link>

          <div className="mt-8">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
              Operator sign in
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Sign in with your provisioned team account.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            {error ? (
              <Alert variant="destructive" data-testid="login-error">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="login-email"
                placeholder="ops@company.com"
                className="h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <Input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-testid="login-password"
                className="h-11"
              />
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={isPending}
              data-testid="login-submit"
              className="h-11 w-full text-base"
            >
              {isPending ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleFillDemo}
              data-testid="login-fill-demo"
              className="h-10 w-full border-hairline bg-panel text-sm font-medium text-ink hover:bg-hover"
            >
              <KeyRound className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>Fill sample login</span>
            </Button>

            <div className="rounded-lg border border-hairline bg-selected/60 px-3.5 py-2.5 text-xs text-muted-foreground">
              <p className="font-semibold text-ink">Demo operator account</p>
              <p className="mt-1 font-mono text-[11px] text-steel-7">
                {DEMO_EMAIL} / {DEMO_PASSWORD}
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
