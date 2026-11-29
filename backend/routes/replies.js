import { Router } from 'express';
import { analyzeReplyAndSuggest } from '../lib/llm.js';
import { sendPushToAllDevices } from '../lib/push.js';
import { getSupabase } from '../lib/supabase.js';

const router = Router();

const PLATFORM_LABELS = {
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  x: 'X',
  email: 'Email',
};

/**
 * POST /api/log-reply
 * Saves inbound reply, classifies sentiment + generates 3 AI reply strategies,
 * updates prospect status, and broadcasts Web Push alerts to registered devices.
 */
router.post('/log-reply', async (req, res, next) => {
  try {
    const { prospect_id, platform, reply_text } = req.body || {};

    if (!prospect_id) {
      return res.status(400).json({ error: 'prospect_id is required.' });
    }
    if (!reply_text || typeof reply_text !== 'string' || !reply_text.trim()) {
      return res.status(400).json({ error: 'reply_text is required.' });
    }

    const supabase = getSupabase();

    // Load prospect details
    const { data: prospect, error: prospectErr } = await supabase
      .from('prospects')
      .select('*')
      .eq('id', prospect_id)
      .single();

    if (prospectErr || !prospect) {
      return res.status(404).json({ error: 'Prospect not found.' });
    }

    const effectivePlatform = String(platform || prospect.platform || 'linkedin').toLowerCase();

    // Load prior message thread for AI context
    const { data: history } = await supabase
      .from('messages')
      .select('direction, content, sent_at')
      .eq('prospect_id', prospect_id)
      .order('sent_at', { ascending: true });

    const aiResult = await analyzeReplyAndSuggest({
      prospectName: prospect.name,
      platform: effectivePlatform,
      bioContext: prospect.bio_context,
      replyText: reply_text.trim(),
      history: history || [],
    });

    const aiSuggestionsPayload = {
      sentiment: aiResult.sentiment,
      analysis: aiResult.analysis,
      suggestions: aiResult.suggestions,
    };

    // Save inbound message to messages table
    const { data: savedMessage, error: msgErr } = await supabase
      .from('messages')
      .insert({
        prospect_id,
        direction: 'inbound',
        platform: effectivePlatform,
        content: reply_text.trim(),
        ai_suggestions: aiSuggestionsPayload,
      })
      .select()
      .single();

    if (msgErr) {
      return res.status(500).json({ error: `Failed to save reply: ${msgErr.message}` });
    }

    // Update prospect status and sentiment
    const { data: updatedProspect, error: updateErr } = await supabase
      .from('prospects')
      .update({
        status: 'replied',
        sentiment: aiResult.sentiment,
      })
      .eq('id', prospect_id)
      .select()
      .single();

    if (updateErr) {
      return res.status(500).json({ error: `Failed to update prospect: ${updateErr.message}` });
    }

    // Broadcast Web Push notification to all subscribed devices
    const platformLabel = PLATFORM_LABELS[effectivePlatform] || effectivePlatform;
    const trimmedPreview = reply_text.trim();
    const bodyPreview =
      trimmedPreview.length > 120 ? `${trimmedPreview.slice(0, 117)}...` : trimmedPreview;

    const pushResult = await sendPushToAllDevices({
      title: `🔥 Reply from ${prospect.name} on ${platformLabel}`,
      body: bodyPreview,
      platform: effectivePlatform,
      sentiment: aiResult.sentiment,
      prospectId: prospect_id,
      tag: `prospect-reply-${prospect_id}`,
    });

    return res.status(201).json({
      message: savedMessage,
      prospect: updatedProspect,
      sentiment: aiResult.sentiment,
      analysis: aiResult.analysis,
      suggestions: aiResult.suggestions,
      push: pushResult,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
