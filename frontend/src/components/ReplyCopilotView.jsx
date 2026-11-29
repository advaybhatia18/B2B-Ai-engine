import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  Copy,
  ExternalLink,
  Inbox,
  Loader2,
  MessageSquarePlus,
  Mic,
  Send,
  Sparkles,
} from 'lucide-react';
import { logProspectReply } from '../lib/api';
import {
  buildProfileUrl,
  copyText,
  formatRelativeTime,
  toVoiceNoteScript,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import { PlatformBadge, SentimentBadge, StatusBadge } from './Badges';

const STRATEGY_META = {
  soft_nudge: {
    badge: 'Soft Nudge',
    subtitle: 'Low-friction rapport builder',
    accent: 'border-sky-500/30 bg-sky-500/5',
  },
  value_drop: {
    badge: 'Value Drop',
    subtitle: 'Insight & proof-driven response',
    accent: 'border-emerald-500/30 bg-emerald-500/5',
  },
  call_close: {
    badge: 'Call Close',
    subtitle: 'Direct 10-minute discovery call pitch',
    accent: 'border-violet-500/30 bg-violet-500/5',
  },
};

function normalizeSuggestions(aiSuggestions) {
  if (!aiSuggestions) return { analysis: '', suggestions: [] };
  if (Array.isArray(aiSuggestions)) {
    return { analysis: '', suggestions: aiSuggestions };
  }
  return {
    analysis: aiSuggestions.analysis || '',
    suggestions: Array.isArray(aiSuggestions.suggestions) ? aiSuggestions.suggestions : [],
  };
}

export function ReplyCopilotView({
  prospects,
  messages,
  selectedProspectId,
  onSelectProspect,
  onNotify,
  onRefresh,
}) {
  const [filterMode, setFilterMode] = useState('active'); // active (replied + sent) | replied | hot | booked
  const [replyInput, setReplyInput] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [copiedCardKey, setCopiedCardKey] = useState(null);

  const inboxProspects = useMemo(() => {
    const base = prospects.filter((p) => {
      if (filterMode === 'replied') return p.status === 'replied';
      if (filterMode === 'hot') return p.sentiment === 'hot';
      if (filterMode === 'booked') return p.status === 'booked';
      return p.status === 'replied' || p.status === 'sent' || p.status === 'booked';
    });

    // Prioritize replied & hot leads first
    return [...base].sort((a, b) => {
      if (a.status === 'replied' && b.status !== 'replied') return -1;
      if (b.status === 'replied' && a.status !== 'replied') return 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [prospects, filterMode]);

  useEffect(() => {
    if (!selectedProspectId && inboxProspects.length > 0) {
      onSelectProspect(inboxProspects[0].id);
    }
  }, [inboxProspects, selectedProspectId, onSelectProspect]);

  const activeProspect = useMemo(
    () => prospects.find((p) => p.id === selectedProspectId) || null,
    [prospects, selectedProspectId]
  );

  const threadMessages = useMemo(() => {
    if (!activeProspect) return [];
    return messages
      .filter((m) => m.prospect_id === activeProspect.id)
      .sort((a, b) => new Date(a.sent_at) - new Date(b.sent_at));
  }, [messages, activeProspect]);

  const latestSuggestionPack = useMemo(() => {
    const inboundWithAi = [...threadMessages]
      .reverse()
      .find((m) => m.direction === 'inbound' && m.ai_suggestions);
    return normalizeSuggestions(inboundWithAi?.ai_suggestions);
  }, [threadMessages]);

  async function handleLogReply(e) {
    e.preventDefault();
    if (!activeProspect) return;
    if (!replyInput.trim()) {
      return onNotify('error', 'Paste the prospect reply before running AI Co-Pilot.');
    }

    setSubmittingReply(true);
    try {
      await logProspectReply({
        prospect_id: activeProspect.id,
        platform: activeProspect.platform,
        reply_text: replyInput.trim(),
      });
      setReplyInput('');
      onNotify(
        'success',
        `Reply logged for ${activeProspect.name}. Sentiment analyzed & push alerts sent!`
      );
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message || 'Failed to log reply.');
    } finally {
      setSubmittingReply(false);
    }
  }

  async function handleCopySuggestion(cardKey, text, logAsOutbound = false) {
    await copyText(text);
    setCopiedCardKey(cardKey);
    setTimeout(() => setCopiedCardKey(null), 1800);

    if (logAsOutbound && supabase && activeProspect) {
      try {
        await supabase.from('messages').insert({
          prospect_id: activeProspect.id,
          direction: 'outbound',
          platform: activeProspect.platform,
          content: text,
        });
        await supabase
          .from('prospects')
          .update({ last_contacted_at: new Date().toISOString() })
          .eq('id', activeProspect.id);
        onNotify('success', 'Copied & logged outbound reply to thread.');
        await onRefresh();
      } catch (err) {
        onNotify('error', err.message);
      }
    } else {
      onNotify('success', voiceMode ? '15s voice-note script copied!' : 'Reply suggestion copied!');
    }
  }

  async function handleUpdateStatus(newStatus) {
    if (!supabase || !activeProspect) return;
    try {
      const { error } = await supabase
        .from('prospects')
        .update({ status: newStatus })
        .eq('id', activeProspect.id);
      if (error) throw error;
      onNotify('success', `Marked ${activeProspect.name} as ${newStatus}.`);
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Sidebar: Threads List */}
      <aside className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 lg:col-span-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">
            Live Inbox ({inboxProspects.length})
          </h2>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {[
            { id: 'active', label: 'All Active' },
            { id: 'replied', label: 'Replied' },
            { id: 'hot', label: 'Hot 🔥' },
            { id: 'booked', label: 'Booked' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                filterMode === f.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {inboxProspects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
            No conversations in this filter yet. Send a message from Action Queue or log a reply.
          </div>
        ) : (
          <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
            {inboxProspects.map((p) => {
              const isSelected = p.id === activeProspect?.id;
              const lastMsg = messages
                .filter((m) => m.prospect_id === p.id)
                .sort((a, b) => new Date(b.sent_at) - new Date(a.sent_at))[0];

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProspect(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500/60 bg-indigo-500/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-zinc-100">{p.name}</span>
                    <SentimentBadge sentiment={p.sentiment} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <PlatformBadge platform={p.platform} size="xs" />
                    <StatusBadge status={p.status} />
                  </div>
                  {lastMsg && (
                    <p className="mt-2 line-clamp-2 text-xs text-zinc-400">
                      <span className="text-zinc-500">
                        {lastMsg.direction === 'inbound' ? 'Them: ' : 'You: '}
                      </span>
                      {lastMsg.content}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right Main Panel: Thread + Log Reply + 3 AI Co-Pilot Cards */}
      <section className="space-y-5 lg:col-span-8">
        {!activeProspect ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <Inbox className="mx-auto h-8 w-8 text-zinc-600" />
            <p className="mt-3 text-sm font-medium text-zinc-300">Select a prospect thread</p>
            <p className="mt-1 text-xs text-zinc-500">
              Choose any contacted or replied lead on the left to view history and run Reply Co-Pilot.
            </p>
          </div>
        ) : (
          <>
            {/* Prospect Thread Header */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-zinc-100">{activeProspect.name}</h2>
                    <PlatformBadge platform={activeProspect.platform} />
                    <SentimentBadge sentiment={activeProspect.sentiment} />
                    <StatusBadge status={activeProspect.status} />
                  </div>
                  {activeProspect.bio_context && (
                    <p className="mt-1 text-xs text-zinc-400">{activeProspect.bio_context}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildProfileUrl(activeProspect.platform, activeProspect.handle_or_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500/50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Profile
                  </a>
                  {activeProspect.status !== 'booked' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('booked')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                    >
                      <CalendarCheck className="h-3.5 w-3.5" />
                      Mark Booked
                    </button>
                  )}
                </div>
              </div>

              {/* Conversation History */}
              <div className="mt-4 max-h-72 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3.5">
                {threadMessages.length === 0 ? (
                  <p className="py-4 text-center text-xs text-zinc-500">
                    No messages logged in this thread yet.
                  </p>
                ) : (
                  threadMessages.map((msg) => {
                    const isOutbound = msg.direction === 'outbound';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                            isOutbound
                              ? 'bg-indigo-600/25 border border-indigo-500/30 text-zinc-100'
                              : 'bg-zinc-800/90 border border-zinc-700/80 text-zinc-100'
                          }`}
                        >
                          {msg.content}
                        </div>
                        <span className="mt-1 px-1 text-[11px] text-zinc-500">
                          {isOutbound ? 'You' : activeProspect.name} ·{' '}
                          {formatRelativeTime(msg.sent_at)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Log Inbound Reply Box */}
              <form onSubmit={handleLogReply} className="mt-4 space-y-2.5">
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <MessageSquarePlus className="h-3.5 w-3.5 text-emerald-400" />
                  Log New Reply from {activeProspect.name} (Triggers AI Analysis + Push Alert)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    placeholder="Paste what they replied on LinkedIn / IG / X / Email..."
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    className="flex-1 rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingReply || !replyInput.trim()}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                  >
                    {submittingReply ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {submittingReply ? 'Analyzing...' : 'Log Reply & Suggest'}
                  </button>
                </div>
              </form>
            </div>

            {/* 3 AI Next-Step Reply Cards + 15s Voice-Note Toggle */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <Sparkles className="h-4 w-4 text-indigo-400" />
                    AI Next-Step Reply Co-Pilot
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {latestSuggestionPack.analysis ||
                      'Log an inbound reply above to generate 3 tailored reply strategies.'}
                  </p>
                </div>

                {/* Toggle: Written Reply vs 15-Second Voice-Note Script */}
                <button
                  type="button"
                  onClick={() => setVoiceMode((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    voiceMode
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <Mic className={`h-3.5 w-3.5 ${voiceMode ? 'text-rose-400' : 'text-zinc-400'}`} />
                  {voiceMode ? '15s Voice-Note Script: ON' : 'Convert to 15s Voice-Note Script'}
                </button>
              </div>

              {latestSuggestionPack.suggestions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  No AI reply suggestions yet for {activeProspect.name}. Log their latest reply above!
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {latestSuggestionPack.suggestions.map((sug, idx) => {
                    const meta = STRATEGY_META[sug.id] || {
                      badge: sug.label || `Option ${idx + 1}`,
                      subtitle: sug.description || '',
                      accent: 'border-zinc-700 bg-zinc-950/60',
                    };
                    const displayContent = voiceMode
                      ? sug.voice_script || toVoiceNoteScript(sug.text, activeProspect.name)
                      : sug.text;
                    const cardKey = `${activeProspect.id}-${sug.id || idx}-${voiceMode ? 'v' : 't'}`;
                    const isCopied = copiedCardKey === cardKey;

                    return (
                      <div
                        key={cardKey}
                        className={`flex flex-col justify-between gap-3 rounded-xl border p-4 ${meta.accent}`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-zinc-100">
                              {meta.badge}
                            </span>
                            {voiceMode && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                                <Mic className="h-2.5 w-2.5" />
                                ~15s Voice
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400">{meta.subtitle}</p>
                          <p className="rounded-lg bg-zinc-950/80 p-2.5 text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap">
                            {displayContent}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCopySuggestion(cardKey, displayContent, false)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {isCopied ? 'Copied!' : 'One-Tap Copy'}
                          </button>

                          <button
                            type="button"
                            title="Copy and log as sent in thread"
                            onClick={() => handleCopySuggestion(cardKey, displayContent, true)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600/80 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 cursor-pointer"
                          >
                            <Send className="h-3 w-3" />
                            Log
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
