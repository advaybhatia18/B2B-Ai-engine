import { Router } from 'express';
import { getSupabase } from '../lib/supabase.js';

const router = Router();

function inferDeviceLabel(userAgent = '', explicitDeviceName) {
  if (explicitDeviceName && typeof explicitDeviceName === 'string' && explicitDeviceName.trim()) {
    return explicitDeviceName.trim();
  }

  const ua = String(userAgent).toLowerCase();
  if (ua.includes('android')) return 'Android';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
  if (ua.includes('windows')) return 'Windows PC';
  if (ua.includes('macintosh') || ua.includes('mac os')) return 'Mac';
  if (ua.includes('linux')) return 'Linux';
  return 'Web Browser';
}

/**
 * POST /api/subscribe
 * Stores or updates a device's Web Push subscription in Supabase push_subscriptions.
 */
router.post('/subscribe', async (req, res, next) => {
  try {
    const { subscription, device_name } = req.body || {};

    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return res.status(400).json({
        error: 'Valid Web Push subscription object with endpoint and keys is required.',
      });
    }

    const deviceLabel = inferDeviceLabel(req.headers['user-agent'], device_name);
    const supabase = getSupabase();

    // Check if this browser endpoint is already registered
    const { data: existing, error: lookupErr } = await supabase
      .from('push_subscriptions')
      .select('id')
      .filter('subscription_json->>endpoint', 'eq', subscription.endpoint)
      .maybeSingle();

    if (lookupErr) {
      return res.status(500).json({ error: `Lookup failed: ${lookupErr.message}` });
    }

    if (existing?.id) {
      const { data: updated, error: updateErr } = await supabase
        .from('push_subscriptions')
        .update({
          device_name: deviceLabel,
          subscription_json: subscription,
        })
        .eq('id', existing.id)
        .select()
        .single();

      if (updateErr) {
        return res.status(500).json({ error: `Failed to update subscription: ${updateErr.message}` });
      }

      return res.json({ status: 'updated', subscription: updated });
    }

    const { data: created, error: insertErr } = await supabase
      .from('push_subscriptions')
      .insert({
        device_name: deviceLabel,
        subscription_json: subscription,
      })
      .select()
      .single();

    if (insertErr) {
      return res.status(500).json({ error: `Failed to save subscription: ${insertErr.message}` });
    }

    return res.status(201).json({ status: 'subscribed', subscription: created });
  } catch (err) {
    next(err);
  }
});

export default router;
