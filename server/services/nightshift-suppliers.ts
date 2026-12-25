import 'server-only';
import {
  TOKEN_RE,
  type Result,
  type SupplierEmergencySettings,
  type SupplierEmergencySettingsWithStatus,
} from '@/lib/contracts';
import {
  evaluateNightShiftAvailability,
  type NightShiftDay,
} from '@/lib/nightshift-schedule';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { admin } from '@/server/db/admin';
import { fail, mapDbError, ok } from '@/server/errors';
import { hashToken } from '@/server/tokens';

function isMissingNightShiftSchema(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (
    err.code === '42703' ||
    err.code === '42P01' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205'
  ) {
    return true;
  }
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('schema cache');
}

export function defaultNightShiftSettings(
  supplierId: string,
  categories: string[] = [],
): SupplierEmergencySettings {
  return {
    supplierId,
    enabled: false,
    availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
    availabilityWindows: [{ start: '20:00', end: '06:00' }],
    weekendAvailable: true,
    holidayAvailable: false,
    emergencyRadiusKm: 15,
    expectedResponseMinutes: 20,
    supportedCategories: categories as SupplierEmergencySettings['supportedCategories'],
    emergencyFeeType: 'none',
    emergencyFixedFeeInr: 0,
    emergencyPercentSurcharge: 0,
    pickupAvailable: true,
    deliveryAvailable: false,
  };
}

export function mapRowToSettingsWithStatus(
  row: {
    supplier_id: string;
    enabled: boolean;
    available_days: string[];
    availability_windows: unknown;
    weekend_available: boolean;
    holiday_available: boolean;
    emergency_radius_km: number | string;
    expected_response_minutes: number;
    supported_categories: string[];
    emergency_fee_type: string;
    emergency_fixed_fee_inr: number | string;
    emergency_percent_surcharge: number | string;
    pickup_available: boolean;
    delivery_available: boolean;
    updated_at?: string;
  },
  nowMs: number = Date.now(),
): SupplierEmergencySettingsWithStatus {
  const windows = Array.isArray(row.availability_windows)
    ? row.availability_windows
        .filter(
          (w): w is { start: string; end: string } =>
            Boolean(w) &&
            typeof (w as { start?: unknown }).start === 'string' &&
            typeof (w as { end?: unknown }).end === 'string',
        )
    : [];

  const availableDays = (row.available_days ?? []) as NightShiftDay[];
  const evalRes = evaluateNightShiftAvailability(
    {
      enabled: row.enabled,
      availableDays,
      availabilityWindows: windows,
      weekendAvailable: row.weekend_available,
      holidayAvailable: row.holiday_available,
    },
    nowMs,
  );

  return {
    supplierId: row.supplier_id,
    enabled: row.enabled,
    availableDays,
    availabilityWindows: windows,
    weekendAvailable: row.weekend_available,
    holidayAvailable: row.holiday_available,
    emergencyRadiusKm: Number(row.emergency_radius_km) || 10,
    expectedResponseMinutes: row.expected_response_minutes || 20,
    supportedCategories:
      (row.supported_categories ?? []) as SupplierEmergencySettings['supportedCategories'],
    emergencyFeeType:
      (row.emergency_fee_type as SupplierEmergencySettings['emergencyFeeType']) ||
      'none',
    emergencyFixedFeeInr: Number(row.emergency_fixed_fee_inr) || 0,
    emergencyPercentSurcharge: Number(row.emergency_percent_surcharge) || 0,
    pickupAvailable: row.pickup_available,
    deliveryAvailable: row.delivery_available,
    isAvailableNow: evalRes.isAvailableNow,
    availabilityReason: evalRes.reason,
    ...(evalRes.activeWindowLabel
      ? { activeWindowLabel: evalRes.activeWindowLabel }
      : {}),
    ...(row.updated_at ? { updatedAt: row.updated_at } : {}),
  };
}

export async function getSupplierEmergencySettings(
  supplierId: string,
  client?: SupabaseClient<Database>,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  const db = client ?? admin;
  const { data: sup, error: supErr } = await db
    .from('suppliers')
    .select('id, categories')
    .eq('id', supplierId)
    .maybeSingle();

  if (supErr) return mapDbError(supErr);
  if (!sup) return fail('not_found', 'Supplier not found');

  try {
    const { data, error } = await db
      .from('supplier_emergency_availability' as never)
      .select('*')
      .eq('supplier_id', supplierId)
      .maybeSingle();

    if (error) {
      if (
        isMissingNightShiftSchema(error) ||
        error.code === '42501' ||
        error.code?.startsWith('PGRST')
      ) {
        const def = defaultNightShiftSettings(supplierId, sup.categories ?? []);
        return ok({
          ...def,
          isAvailableNow: false,
          availabilityReason: 'Emergency availability is disabled',
        });
      }
      return mapDbError(error);
    }

    if (!data) {
      const def = defaultNightShiftSettings(supplierId, sup.categories ?? []);
      return ok({
        ...def,
        isAvailableNow: false,
        availabilityReason: 'Emergency availability is disabled',
      });
    }

    return ok(mapRowToSettingsWithStatus(data as never));
  } catch {
    const def = defaultNightShiftSettings(supplierId, sup.categories ?? []);
    return ok({
      ...def,
      isAvailableNow: false,
      availabilityReason: 'Emergency availability is disabled',
    });
  }
}

export async function upsertSupplierEmergencySettings(
  input: SupplierEmergencySettings,
  operatorClient?: SupabaseClient<Database>,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  const nowIso = new Date().toISOString();
  const payload = {
    supplier_id: input.supplierId,
    enabled: input.enabled,
    available_days: input.availableDays,
    availability_windows: input.availabilityWindows,
    weekend_available: input.weekendAvailable,
    holiday_available: input.holidayAvailable,
    emergency_radius_km: input.emergencyRadiusKm,
    expected_response_minutes: input.expectedResponseMinutes,
    supported_categories: input.supportedCategories,
    emergency_fee_type: input.emergencyFeeType,
    emergency_fixed_fee_inr: input.emergencyFixedFeeInr,
    emergency_percent_surcharge: input.emergencyPercentSurcharge,
    pickup_available: input.pickupAvailable,
    delivery_available: input.deliveryAvailable,
    updated_at: nowIso,
  };

  try {
    const { data, error } = await admin
      .from('supplier_emergency_availability' as never)
      .upsert(payload as never, { onConflict: 'supplier_id' })
      .select('*')
      .single();

    if (error || !data) {
      if (operatorClient) {
        const fb = await operatorClient
          .from('supplier_emergency_availability' as never)
          .upsert(payload as never, { onConflict: 'supplier_id' })
          .select('*')
          .single();
        if (!fb.error && (fb as { data?: unknown }).data) {
          return ok(mapRowToSettingsWithStatus((fb as { data: unknown }).data as never));
        }
        if (fb.error) {
          return fail(
            'internal',
            `Could not save NightShift settings (${fb.error.code ?? 'unknown'}: ${fb.error.message})`,
          );
        }
      }
      console.error('[nightshift] upsert error:', error?.code, error?.message);
      if (isMissingNightShiftSchema(error)) {
        return fail(
          'internal',
          'Apply supabase/apply_nightshift_fix.sql in Supabase SQL Editor to save emergency availability.',
        );
      }
      if (error?.code === '42501') {
        return fail(
          'internal',
          'Permission denied (42501). Apply supabase/apply_nightshift_fix.sql in Supabase or check SUPABASE_SECRET_KEY in .env.',
        );
      }
      return fail(
        'internal',
        `Could not save NightShift settings (${error?.code ?? 'unknown'}: ${error?.message ?? 'no data'})`,
      );
    }

    return ok(mapRowToSettingsWithStatus(data as never));
  } catch (err) {
    if (operatorClient) {
      const fb = await operatorClient
        .from('supplier_emergency_availability' as never)
        .upsert(payload as never, { onConflict: 'supplier_id' })
        .select('*')
        .single();
      if (!fb.error && (fb as { data?: unknown }).data) {
        return ok(mapRowToSettingsWithStatus((fb as { data: unknown }).data as never));
      }
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('RATE_LIMIT_SALT') || msg.includes('SUPABASE_SECRET_KEY') || msg.includes('APP_BASE_URL')) {
      return fail(
        'internal',
        'Server .env is missing or invalid (check SUPABASE_SECRET_KEY, APP_BASE_URL, and RATE_LIMIT_SALT >= 16 chars).',
      );
    }
    return fail('internal', `Failed to save NightShift settings: ${msg}`);
  }
}

export async function upsertSupplierEmergencySettingsByOfferToken(
  token: string,
  input: Omit<SupplierEmergencySettings, 'supplierId'>,
): Promise<Result<SupplierEmergencySettingsWithStatus>> {
  if (!TOKEN_RE.test(token)) {
    return fail('not_found', 'This link is not valid');
  }

  const tokenHash = hashToken(token);
  const { data: offer, error } = await admin
    .from('offers')
    .select('supplier_id')
    .eq('token_hash', tokenHash)
    .is('token_revoked_at', null)
    .maybeSingle();

  if (error) return mapDbError(error);
  if (!offer) return fail('not_found', 'This link is not valid');

  return upsertSupplierEmergencySettings({
    ...input,
    supplierId: offer.supplier_id,
  });
}
