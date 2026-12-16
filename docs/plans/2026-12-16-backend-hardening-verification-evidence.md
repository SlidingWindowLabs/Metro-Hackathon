# Backend Hardening Verification Evidence

- Date: 2026-12-16
- Target Supabase project ref: NOT PROVIDED (user stated "not deployed yet")
- Target URL: NOT PROVIDED
- Operator: saptanshu
- Rule: test project only / isolated verification data only (`is_sample=true` or `VERIFICATION_` prefix), cleanup required. **No hosted DB actions run.**

## Baseline
| Check | Command | Result | Notes |
|---|---|---|---|
| Lint | `npm run lint` | PASS (exit 0) | 1 warning: `tests/unit/phase3.test.ts` unused `_cols` (pre-existing; not hardened in this pass). Fixed blocking `hooks/use-mobile.ts` setState-in-effect lint error minimally. |
| Unit/contract tests | `npm test` | PASS | 7 files passed, 1 skipped; 58 tests passed, 1 skipped. Skipped: `tests/integration/backend.test.ts` (gated on hosted Supabase env). |
| Build | `npm run build` | PASS | Next.js 16.5.1 (Turbopack) production build succeeded. |
| Secret bundle scan | `npm run build && ! grep -r "sb_secret_" .next/static` | PASS | No `sb_secret_` match in `.next/static`. |

## DB/RLS/Functions
| ID | Check | Command/SQL | Result | Notes |
|---|---|---|---|---|
| W1-T1.1 | Apply migrations to TEST project | `supabase db push` | BLOCKED | No separate hosted TEST Supabase project/ref provided. |
| W1-T1.2 | Schema objects/constraints/indexes | SQL checks | BLOCKED | Needs TEST project. |
| W1-T1.3 | RLS/grant matrix (AC-060/BE-DB-01/05) | SQL role checks | BLOCKED | Needs TEST project. |
| W1-T1.4 | Function/state-machine smoke | SQL/RPC checks | BLOCKED | Needs TEST project. |
| W1-T1.5 | Storage/realtime checks | SQL/dashboard/SDK checks | BLOCKED | Needs TEST project. |

## Tests
| Suite | Command | Result | Notes |
|---|---|---|---|
| Vitest (local) | `npm test` | PASS | 58 passed, 1 skipped (hosted integration gated). |
| pgTAP | `supabase test db` | BLOCKED | No `supabase/tests` suite yet; also no TEST project/runner confirmed. |
| Hosted integration | `npm run test:integration` (TEST env) | BLOCKED | Needs TEST project env; `tests/integration/backend.test.ts` currently gated by missing Supabase env. |

## API/Script checks
| ID | Check | Command | Result | Notes |
|---|---|---|---|---|
| W4 | API/security/logging/bundle checks | targeted tests/curls/scan | PARTIAL | Bundle secret scan PASS; existing unit/contract route tests PASS. Full hosted/API smoke pending TEST env + deployment target. |
| W5 | purge/cleanup/orphan scripts dry-run | `npx tsx scripts/*` | BLOCKED | Needs confirmed TEST env; dry-run not executed against unknown/default env. |

## Fixes
| ID | Problem | Fix (file/migration) | Result |
|---|---|---|---|
| BE-PL-02/lint | `hooks/use-mobile.ts` triggered react-hooks `set-state-in-effect` lint error blocking baseline | `hooks/use-mobile.ts` switched to `useSyncExternalStore` (minimal, no behavior change intended) | Local lint passes |

## Cleanup
| Item | Command | Result |
|---|---|---|
| Verification rows/objects | purge/SQL cleanup | N/A | No hosted verification data created. |
