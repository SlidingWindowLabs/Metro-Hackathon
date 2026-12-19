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
import { admin } from '@/server/db/admin';
import { env } from '@/server/env';
import { operatorOrForbidden } from '@/server/db/session';
import { fail, ok, zodFail } from '@/server/errors';
import { hashToken, newToken } from '@/server/tokens';

export async function assignRunnerAction(
  input: AssignRunnerInput,
): Promise<Result<{ runnerUrl: string; waUrl: string }>> {
  return guarded('assignRunner', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = AssignRunnerSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    const { requestId, runnerName, runnerPhone, vehicleInfo, notes } =
      parsed.data;

    const { data: req } = await admin
      .from('requests')
      .select('id, ref, status, part_text')
      .eq('id', requestId)
      .maybeSingle();

    if (!req) return fail('not_found', 'Request not found');
    if (!['ACCEPTED', 'READY'].includes(req.status)) {
      return fail(
        'conflict',
        'Runner can only be assigned after an offer is accepted',
      );
    }

    const { data: acceptedOffer } = await admin
      .from('offers')
      .select('id, supplier_id')
      .eq('request_id', requestId)
      .eq('status', 'accepted')
      .maybeSingle();

    if (!acceptedOffer) {
      return fail('conflict', 'No accepted offer found for this request');
    }

    const { token, hash } = newToken();

    const { error: upsertErr } = await admin
      .from('deliveries')
      .upsert(
        {
          request_id: requestId,
          offer_id: acceptedOffer.id,
          token_hash: hash,
          runner_name: runnerName,
          runner_phone: runnerPhone,
          vehicle_info: vehicleInfo || null,
          notes: notes || null,
          status: 'assigned',
        },
        { onConflict: 'request_id' },
      );

    if (upsertErr) {
      return fail('internal', 'Failed to assign runner');
    }

    await admin.from('events').insert({
      request_id: requestId,
      offer_id: acceptedOffer.id,
      type: 'MANUAL_NOTE',
      actor: 'operator',
      payload: {
        label: `Runner assigned: ${runnerName}`,
        runnerName,
      },
    });

    const runnerUrl = `/d/${token}`;
    const fullRunnerUrl = `${env.APP_BASE_URL.replace(/\/+$/, '')}${runnerUrl}`;
    const waText = `Pickup task for ${req.ref} (${req.part_text}). Open your delivery pass: ${fullRunnerUrl}`;
    const waUrl = `https://wa.me/91${runnerPhone}?text=${encodeURIComponent(waText)}`;

    return ok({ runnerUrl, waUrl });
  });
}

export async function runnerUpdateStatusAction(
  input: RunnerUpdateInput,
): Promise<Result<{ status: DeliveryStatus }>> {
  return guarded('runnerUpdateStatus', async () => {
    const parsed = RunnerUpdateSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    const { token, action, notes } = parsed.data;
    const tokenHash = hashToken(token);

    const { data: delRaw } = await admin
      .from('deliveries')
      .select('id, request_id, offer_id, status, runner_name')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!delRaw) return fail('not_found', 'Delivery pass not found');
    const delivery = delRaw as {
      id: string;
      request_id: string;
      offer_id: string;
      status: DeliveryStatus;
      runner_name: string;
    };

    const nowIso = new Date().toISOString();

    if (action === 'picked_up') {
      if (delivery.status === 'delivered') {
        return fail('conflict', 'Delivery is already completed');
      }
      await admin
        .from('deliveries')
        .update({
          status: 'picked_up',
          pickup_at: nowIso,
          ...(notes ? { notes } : {}),
        })
        .eq('id', delivery.id);

      const { error: transErr } = await admin.rpc('apply_transition', {
        p_request_id: delivery.request_id,
        p_to: 'READY',
        p_actor: 'operator',
      });
      if (transErr && transErr.message !== 'illegal_transition') {
        return fail('conflict', 'Could not mark request as ready');
      }

      await admin.from('events').insert({
        request_id: delivery.request_id,
        offer_id: delivery.offer_id,
        type: 'STATUS_CHANGED',
        actor: 'system',
        payload: {
          label: `Picked up from supplier by ${delivery.runner_name}`,
          to: 'READY',
        },
      });

      return ok<{ status: DeliveryStatus }>({ status: 'picked_up' });
    }

    await admin
      .from('deliveries')
      .update({
        status: 'delivered',
        delivered_at: nowIso,
        ...(notes ? { notes } : {}),
      })
      .eq('id', delivery.id);

    const { error: recErr } = await admin.rpc('apply_transition', {
      p_request_id: delivery.request_id,
      p_to: 'RECEIVED',
      p_actor: 'buyer',
    });
    if (recErr && recErr.message !== 'illegal_transition') {
      return fail('conflict', 'Could not mark request as received');
    }

    await admin.from('events').insert({
      request_id: delivery.request_id,
      offer_id: delivery.offer_id,
      type: 'RECEIVED',
      actor: 'system',
      payload: {
        label: `Delivered to plant by ${delivery.runner_name}`,
        to: 'RECEIVED',
      },
    });

    return ok<{ status: DeliveryStatus }>({ status: 'delivered' });
  });
}
