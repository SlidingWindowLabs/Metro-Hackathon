import 'server-only';
import type { NotificationItem, Result } from '@/lib/contracts';
import { admin } from '@/server/db/admin';
import { mapDbError, ok } from '@/server/errors';

export async function recordNotification(params: {
  recipientRole: 'operator' | 'supplier';
  recipientId?: string;
  requestId?: string;
  offerId?: string;
  eventType: string;
  title: string;
  body: string;
  channel?: 'in_app' | 'whatsapp_link';
}): Promise<void> {
  try {
    await admin.from('notifications' as never).insert({
      recipient_role: params.recipientRole,
      recipient_id: params.recipientId ?? null,
      request_id: params.requestId ?? null,
      offer_id: params.offerId ?? null,
      event_type: params.eventType,
      title: params.title,
      body: params.body,
      channel: params.channel ?? 'in_app',
    } as never);
  } catch {
    // Graceful no-op if migration 0012 is not yet applied
  }
}

export async function listOperatorNotifications(
  limit: number = 25,
): Promise<Result<NotificationItem[]>> {
  const { data, error } = await admin
    .from('notifications' as never)
    .select('*')
    .eq('recipient_role', 'operator')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return ok([]);
    }
    return mapDbError(error);
  }

  const items: NotificationItem[] = (
    (data ?? []) as Array<{
      id: string;
      recipient_role: 'operator' | 'supplier';
      request_id: string | null;
      offer_id: string | null;
      event_type: string;
      title: string;
      body: string;
      channel: 'in_app' | 'whatsapp_link';
      read_at: string | null;
      created_at: string;
    }>
  ).map((r) => ({
    id: r.id,
    recipientRole: r.recipient_role,
    ...(r.request_id ? { requestId: r.request_id } : {}),
    ...(r.offer_id ? { offerId: r.offer_id } : {}),
    eventType: r.event_type,
    title: r.title,
    body: r.body,
    channel: r.channel,
    ...(r.read_at ? { readAt: r.read_at } : {}),
    createdAt: r.created_at,
  }));

  return ok(items);
}

export async function markNotificationRead(
  notificationId: string,
): Promise<Result<null>> {
  const { error } = await admin
    .from('notifications' as never)
    .update({ read_at: new Date().toISOString() } as never)
    .eq('id', notificationId);

  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return ok(null);
    }
    return mapDbError(error);
  }
  return ok(null);
}
