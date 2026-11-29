import { useMemo, useState } from 'react';
import {
  Archive,
  Clock,
  CopyCheck,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { fetchFollowups, personalizePitch } from '../lib/api';
import { buildProfileUrl, copyText, formatRelativeTime, PLATFORMS } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { PlatformBadge } from './Badges';

export function ActionQueueView({ prospects, campaigns, onNotify, onRefresh }) {
  const [platformFilter, setPlatformFilter] = useState('all');
  const [draftOverrides, setDraftOverrides] = useState({});
  const [busyIds, setBusyIds] = useState(new Set());
  const [copiedId, setCopiedId] = useState(null);

  // Follow-ups state
  const [followups, setFollowups] = useState([]);
  const [loadingFollowups, setLoadingFollowups] = useState(false);
  const [followupsLoaded, setFollowupsLoaded] = useState(false);

  const campaignMap = useMemo(
    () => Object.fromEntries(campaigns.map((c) => [c.id, c])),
    [campaigns]
  );

  const queuedProspects = useMemo(() => {
    return prospects
      .filter((p) => p.status === 'queued')
      .filter((p) => platformFilter === 'all' || p.platform === platformFilter);
  }, [prospects, platformFilter]);

  function getMessageDraft(prospect) {
    if (draftOverrides[prospect.id] !== undefined) {
      return draftOverrides[prospect.id];
    }
    if (prospect.personalized_pitch) {
      return prospect.personalized_pitch;
    }
    const camp = campaignMap[prospect.campaign_id];
    return camp?.base_pitch || '';
  }

  async function handleRegenerate(prospect) {
    const camp = campaignMap[prospect.campaign_id];
    const basePitch = camp?.base_pitch || getMessageDraft(prospect);
    if (!basePitch) {
      return onNotify('error', 'No base pitch found. Attach a campaign or type a draft first.');
    }

    setBusyIds((prev) => new Set(prev).add(prospect.id));
    try {
      const res = await personalizePitch({
        prospect_id: prospect.id,
        base_pitch: basePitch,
        prospect_name: prospect.name,
        platform: prospect.platform,
        bio_context: prospect.bio_context || '',
      });
      setDraftOverrides((prev) => ({
        ...prev,
        [prospect.id]: res.personalized_pitch,
      }));
      onNotify('success', `Generated fresh AI pitch for ${prospect.name}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message || 'Personalization failed.');
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(prospect.id);
        return next;
      });
    }
  }

  async function handleCopyAndOpen(prospect) {
    if (!supabase) return onNotify('error', 'Supabase is not configured.');
    const content = getMessageDraft(prospect).trim();
    if (!content) {
      return onNotify('error', 'Message is empty. Generate or write a pitch first.');
    }

    // Open profile synchronously on click so mobile/desktop pop-up blockers allow it
    const targetUrl = buildProfileUrl(prospect.platform, prospect.handle_or_url);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');

    setBusyIds((prev) => new Set(prev).add(prospect.id));
    try {
      await copyText(content);
      setCopiedId(prospect.id);
      setTimeout(() => setCopiedId(null), 2000);

      const nowIso = new Date().toISOString();
      const { error: msgErr } = await supabase.from('messages').insert({
        prospect_id: prospect.id,
        direction: 'outbound',
        platform: prospect.platform,
        content,
      });
      if (msgErr) throw msgErr;

      const { error: updErr } = await supabase
        .from('prospects')
        .update({
          status: 'sent',
          personalized_pitch: content,
          last_contacted_at: nowIso,
        })
        .eq('id', prospect.id);
      if (updErr) throw updErr;

      onNotify('success', `Copied pitch, opened ${prospect.name}'s profile, and marked as Sent.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message || 'Failed to log outbound message.');
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(prospect.id);
        return next;
      });
    }
  }

  async function handleArchive(prospect) {
    if (!supabase) return;
    setBusyIds((prev) => new Set(prev).add(prospect.id));
    try {
      const { error } = await supabase
        .from('prospects')
        .update({ status: 'archived' })
        .eq('id', prospect.id);
      if (error) throw error;
      onNotify('info', `Archived ${prospect.name}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(prospect.id);
        return next;
      });
    }
  }

  async function handleCheckFollowups() {
    setLoadingFollowups(true);
    try {
      const data = await fetchFollowups();
      setFollowups(data.followups || []);
      setFollowupsLoaded(true);
      if ((data.followups || []).length === 0) {
        onNotify('info', 'No sent prospects older than 3 days need a follow-up right now.');
      }
    } catch (err) {
      onNotify('error', err.message || 'Failed to load 3+ day follow-ups.');
    } finally {
      setLoadingFollowups(false);
    }
  }

  async function handleSendFollowup(item) {
    if (!supabase) return;
    const { prospect, draft } = item;
    const targetUrl = buildProfileUrl(prospect.platform, prospect.handle_or_url);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');

    try {
      await copyText(draft);
      const nowIso = new Date().toISOString();
      await supabase.from('messages').insert({
        prospect_id: prospect.id,
        direction: 'outbound',
        platform: prospect.platform,
        content: draft,
      });
      await supabase
        .from('prospects')
        .update({ last_contacted_at: nowIso })
        .eq('id', prospect.id);

      setFollowups((prev) => prev.filter((f) => f.prospect.id !== prospect.id));
      onNotify('success', `Follow-up bump copied & logged for ${prospect.name}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message || 'Failed to log follow-up.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Platform Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Safe Send Action Queue ({queuedProspects.length})
          </h2>
          <p className="text-xs text-zinc-400">
            One-click copies your anti-spam AI message, opens their profile, and logs the send.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                platformFilter === 'all'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All
            </button>
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlatformFilter(p.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  platformFilter === p.id
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCheckFollowups}
            disabled={loadingFollowups}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
          >
            {loadingFollowups ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clock className="h-3.5 w-3.5 text-amber-400" />
            )}
            Check 3+ Day Follow-ups
          </button>
        </div>
      </div>

      {/* Follow-ups Panel */}
      {followupsLoaded && followups.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-amber-200">
                Ready for Non-Pushy Follow-Up ({followups.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setFollowupsLoaded(false)}
              className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {followups.map((item) => (
              <div
                key={item.prospect.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-amber-500/20 bg-zinc-950/80 p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-100">{item.prospect.name}</span>
                      <PlatformBadge platform={item.prospect.platform} size="xs" />
                    </div>
                    <span className="text-xs text-amber-300">
                      {item.days_since_contact}d since contact
                    </span>
                  </div>
                  <p className="rounded-lg bg-zinc-900 p-2.5 text-xs text-zinc-200 whitespace-pre-wrap">
                    {item.draft}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSendFollowup(item)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-amber-500 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Copy Bump &amp; Open Profile
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Queued Prospects List */}
      {queuedProspects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
          <Send className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="mt-3 text-sm font-medium text-zinc-300">Action Queue is clear</p>
          <p className="mt-1 text-xs text-zinc-500">
            Add new prospects in the Campaigns &amp; Feeder tab to populate your queue.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {queuedProspects.map((prospect) => {
            const camp = campaignMap[prospect.campaign_id];
            const draft = getMessageDraft(prospect);
            const isBusy = busyIds.has(prospect.id);
            const isCopied = copiedId === prospect.id;

            return (
              <article
                key={prospect.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 transition hover:border-zinc-700"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-zinc-100">{prospect.name}</h3>
                        <PlatformBadge platform={prospect.platform} size="xs" />
                        {camp && (
                          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                            {camp.name}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-400">
                        {prospect.handle_or_url} · Added {formatRelativeTime(prospect.created_at)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleArchive(prospect)}
                      disabled={isBusy}
                      title="Archive prospect"
                      className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-300 cursor-pointer"
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                  </div>

                  {prospect.bio_context && (
                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-400">
                      <span className="font-medium text-zinc-300">Context: </span>
                      {prospect.bio_context}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        {prospect.personalized_pitch
                          ? 'AI-Personalized Pitch'
                          : 'Draft (Click Regenerate for AI Hook)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRegenerate(prospect)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-indigo-300 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                        Regenerate
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={draft}
                      onChange={(e) =>
                        setDraftOverrides((prev) => ({
                          ...prev,
                          [prospect.id]: e.target.value,
                        }))
                      }
                      placeholder="Write or generate a personalized message..."
                      className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy || !draft.trim()}
                    onClick={() => handleCopyAndOpen(prospect)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                  >
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isCopied ? (
                      <CopyCheck className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <ExternalLink className="h-4 w-4" />
                    )}
                    {isCopied ? 'Copied & Marked Sent!' : 'Copy & Open Profile'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
