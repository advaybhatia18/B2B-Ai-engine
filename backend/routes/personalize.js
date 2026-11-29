import { Router } from 'express';
import { generatePersonalizedPitch } from '../lib/llm.js';
import { getSupabase, isSupabaseConfigured } from '../lib/supabase.js';

const router = Router();
const VALID_PLATFORMS = new Set(['linkedin', 'instagram', 'x', 'email']);

/**
 * POST /api/personalize
 * Generates an anti-spam personalized pitch + 1-line icebreaker and persists it to Supabase.
 */
router.post('/personalize', async (req, res, next) => {
  try {
    const {
      prospect_id,
      base_pitch,
      prospect_name,
      platform = 'linkedin',
      bio_context = '',
    } = req.body || {};

    if (!base_pitch || typeof base_pitch !== 'string' || !base_pitch.trim()) {
      return res.status(400).json({ error: 'base_pitch is required.' });
    }

    if (!prospect_name || typeof prospect_name !== 'string' || !prospect_name.trim()) {
      return res.status(400).json({ error: 'prospect_name is required.' });
    }

    const normalizedPlatform = String(platform).toLowerCase();
    if (!VALID_PLATFORMS.has(normalizedPlatform)) {
      return res.status(400).json({
        error: 'platform must be one of: linkedin, instagram, x, email.',
      });
    }

    const generated = await generatePersonalizedPitch({
      basePitch: base_pitch.trim(),
      prospectName: prospect_name.trim(),
      platform: normalizedPlatform,
      bioContext: String(bio_context || '').trim(),
    });

    let updatedProspect = null;
    if (prospect_id) {
      if (!isSupabaseConfigured()) {
        return res.status(503).json({
          error: 'Supabase is not configured to persist personalized_pitch.',
        });
      }

      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('prospects')
        .update({ personalized_pitch: generated.personalized_pitch })
        .eq('id', prospect_id)
        .select()
        .single();

      if (error) {
        return res.status(500).json({ error: `Failed to update prospect: ${error.message}` });
      }
      updatedProspect = data;
    }

    return res.json({
      prospect_id: prospect_id || null,
      icebreaker_hook: generated.icebreaker_hook,
      personalized_pitch: generated.personalized_pitch,
      prospect: updatedProspect,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
