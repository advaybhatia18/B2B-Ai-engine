import webpush from 'web-push';
import { getSupabase, isSupabaseConfigured } from './supabase.js';

let vapidConfigured = false;

/**
 * Configures VAPID credentials for web-push if environment variables are provided.
 */
export function initWebPush() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_EMAIL } = process.env;
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_EMAIL) {
    webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    vapidConfigured = true;
  } else {
    vapidConfigured = false;
  }
  return vapidConfigured;
}

export function isPushConfigured() {
  return vapidConfigured;
}

/**
 * Sends a Web Push notification to all registered devices in Supabase push_subscriptions.
 * Automatically removes expired (404/410) subscriptions.
 */
export async function sendPushToAllDevices(payload) {
  if (!vapidConfigured || !isSupabaseConfigured()) {
    return { sent: 0, failed: 0, skipped: true };
  }

  const supabase = getSupabase();
  const { data: subscriptions, error } = await supabase
    .from('push_subscriptions')
    .select('id, device_name, subscription_json');

  if (error) {
    console.error('[web-push] Failed to load push_subscriptions:', error.message);
    return { sent: 0, failed: 0, error: error.message };
  }

  if (!subscriptions || subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const serializedPayload = JSON.stringify(payload);
  let sent = 0;
  let failed = 0;
  const expiredIds = [];

  await Promise.all(
    subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(row.subscription_json, serializedPayload);
        sent += 1;
      } catch (err) {
        failed += 1;
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredIds.push(row.id);
        } else {
          console.error(
            `[web-push] Failed sending to ${row.device_name || row.id}:`,
            err?.message || err
          );
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return { sent, failed, pruned: expiredIds.length };
}
