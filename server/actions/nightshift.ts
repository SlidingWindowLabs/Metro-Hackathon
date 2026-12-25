'use server';

import { z } from 'zod';
import {
  SupplierEmergencySettingsSchema,
  TOKEN_RE,
  type NightShiftView,
  type NotificationItem,
  type Result,
  type SourcingStage,
  type SupplierEmergencySettings,
  type SupplierEmergencySettingsWithStatus,
} from '@/lib/contracts';
import { guarded } from '@/server/actions/_wrap';
import { operatorOrForbidden } from '@/server/db/session';
import { fail, zodFail } from '@/server/errors';
import {
  getNightShiftView,
  runNightShiftDiscovery,
} from '@/server/services/nightshift';
import {
  getSupplierEmergencySettings,
  upsertSupplierEmergencySettings,
  upsertSupplierEmergencySettingsByOfferToken,
} from '@/server/services/nightshift-suppliers';
import {
  listOperatorNotifications,
  markNotificationRead,
} from '@/server/services/notifications';

export async function getSupplierEmergencySettingsAction(
  supplierId: string,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  return guarded('getSupplierEmergencySettings', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return getSupplierEmergencySettings(supplierId, auth.supabase);
  });
}

export async function updateSupplierEmergencySettingsAction(
  input: SupplierEmergencySettings,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  return guarded('updateSupplierEmergencySettings', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = SupplierEmergencySettingsSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return upsertSupplierEmergencySettings(parsed.data, auth.supabase);
  });
}

export async function updateSupplierEmergencySettingsByTokenAction(
  token: string,
  input: Omit<SupplierEmergencySettings, 'supplierId'>,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  return guarded('updateSupplierEmergencySettingsByToken', async () => {
    if (!TOKEN_RE.test(token)) {
      return fail('not_found', 'This link is not valid');
    }

    const parsed = SupplierEmergencySettingsSchema.omit({
      supplierId: true,
    }).safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return upsertSupplierEmergencySettingsByOfferToken(token, parsed.data);
  });
}

const NightShiftDiscoverySchema = z.object({
  requestId: z.string().uuid(),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
});

export async function findEmergencySuppliersAction(
  input: z.infer<typeof NightShiftDiscoverySchema>,
): Promise<Result<NightShiftView>> {
  return guarded('findEmergencySuppliers', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;

    const parsed = NightShiftDiscoverySchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error.issues);

    return runNightShiftDiscovery(
      parsed.data.requestId,
      (parsed.data.stage ?? 1) as SourcingStage,
      parsed.data.radiusKm,
      auth.supabase,
    );
  });
}

export async function getNightShiftViewAction(
  requestId: string,
): Promise<Result<NightShiftView>> {
  return guarded('getNightShiftView', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return getNightShiftView(requestId, { client: auth.supabase });
  });
}

export async function listOperatorNotificationsAction(): Promise<
  Result<NotificationItem[]>
> {
  return guarded('listOperatorNotifications', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return listOperatorNotifications();
  });
}

export async function markNotificationReadAction(
  notificationId: string,
): Promise<Result<null>> {
  return guarded('markNotificationRead', async () => {
    const auth = await operatorOrForbidden();
    if (!auth.ok) return auth;
    return markNotificationRead(notificationId);
  });
}
