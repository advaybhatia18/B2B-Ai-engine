import { Router } from 'express';
import { generateFollowupDraft, isLlmConfigured } from '../lib/llm.js';
import { getSupabase } from '../lib/supabase.js';

const router = Router();
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * GET /api/followups
 * Finds prospects with status='sent' contacted more than 3 days ago and generates
 * non-pushy follow-up bump drafts.
 */
router.get('/followups', async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const cutoffIso = new Date(Date.now() - THREE_DAYS_MS).toISOString();

    const { data: staleProspects, error } = await supabase
      .from('prospects')
      .select('*')
      .eq('status', 'sent')
      .not('last_contacted_at', 'is', null)
      .lt('last_contacted_at', cutoffIso)
      .order('last_contacted_at', { ascending: true })
      .limit(15);

    if (error) {
      return res.status(500).json({ error: `Failed to fetch follow-up candidates: ${error.message}` });
    }

    if (!staleProspects || staleProspects.length === 0) {
      return res.json({ count: 0, followups: [] });
    }

    const llmReady = isLlmConfigured();

    const followups = await Promise.all(
      staleProspects.map(async (prospect) => {
        const daysSinceContact = Math.max(
          3,
          Math.floor((Date.now() - new Date(prospect.last_contacted_at).getTime()) / (24 * 60 * 60 * 1000))
        );

        let draft = `Hey ${prospect.name}, floating this back up lightly in case it got buried — totally no rush if timing isn't right on your end.`;

        if (llmReady) {
          try {
            const generated = await generateFollowupDraft({
              prospectName: prospect.name,
              platform: prospect.platform,
              bioContext: prospect.bio_context,
              previousPitch: prospect.personalized_pitch,
              daysSinceContact,
            });
            if (generated) {
              draft = generated;
            }
          } catch (llmErr) {
            console.warn(
              `[followups] LLM fallback used for prospect ${prospect.id}:`,
              llmErr.message
            );
          }
        }

        return {
          prospect,
          days_since_contact: daysSinceContact,
          draft,
        };
      })
    );

    return res.json({
      count: followups.length,
      followups,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
