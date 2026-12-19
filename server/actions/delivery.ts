'use server';

import {
  AssignRunnerSchema,
  RunnerUpdateSchema,
  type AssignRunnerInput,
  type DeliveryStatus,
  type Result,
  type RunnerUpdateInput,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { zodFail } from '@/server/errors';
import {
  assignRunner,
  runnerUpdateStatus,
} from '@/server/services/deliveries';

export async function assignRunnerAction(
  input: AssignRunnerInput,
): Promise<Result<{ runnerUrl: string; waUrl: string }>> {
  return guarded('assignRunner', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = AssignRunnerSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return assignRunner(parsed.data);
  });
}

export async function runnerUpdateStatusAction(
  input: RunnerUpdateInput,
): Promise<Result<{ status: DeliveryStatus }>> {
  return guarded('runnerUpdateStatus', async () => {
    const parsed = RunnerUpdateSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return runnerUpdateStatus(parsed.data);
  });
}
