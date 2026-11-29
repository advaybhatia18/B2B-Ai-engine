import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  Copy,
  Flame,
  MessageSquareReply,
  Search,
  Send,
} from 'lucide-react';
import { copyText, formatRelativeTime, PLATFORMS } from '../lib/constants';
import { PlatformBadge, SentimentBadge, StatusBadge } from './Badges';

export function HistoryAnalyticsView({
  prospects,
  campaigns,
  messages,
  streakDays,
  sentToday,
  onNotify,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedMsgId, setCopiedMsgId] = useState(null);

  const prospectMap = useMemo(
    () => Object.fromEntries(prospects.map((p) => [p.id, p])),
    [prospects]
  );

  const campaignMap = useMemo(
    () => Object.fromEntries(campaigns.map((c) => [c.id, c])),
    [campaigns]
  );

  const outboundMessages = useMemo(
    () =>
      messages
        .filter((m) => m.direction === 'outbound')
        .sort((a, b) => new Date(b.sent_at) - new Date(a.sent_at)),
    [messages]
  );

  const stats = useMemo(() => {
    const contactedCount = prospects.filter((p) => p.status !== 'queued').length;
    const repliedCount = prospects.filter(
      (p) => p.status === 'replied' || p.status === 'booked'
    ).length;
    const hotCount = prospects.filter((p) => p.sentiment === 'hot').length;
    const bookedCount = prospects.filter((p) => p.status === 'booked').length;
    const replyRate = contactedCount > 0 ? Math.round((repliedCount / contactedCount) * 100) : 0;

    const byPlatform = Object.fromEntries(PLATFORMS.map((p) => [p.id, 0]));
    outboundMessages.forEach((m) => {
      byPlatform[m.platform] = (byPlatform[m.platform] || 0) + 1;
    });

    return {
      totalOutbound: outboundMessages.length,
      repliedCount,
      replyRate,
      hotCount,
      bookedCount,
      byPlatform,
    };
  }, [prospects, outboundMessages]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return outboundMessages.filter((msg) => {
      const prospect = prospectMap[msg.prospect_id];
      const campaign = prospect ? campaignMap[prospect.campaign_id] : null;

      if (platformFilter !== 'all' && msg.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && prospect?.status !== statusFilter) return false;

      if (!q) return true;
      const haystack = [
        prospect?.name,
        prospect?.handle_or_url,
        campaign?.name,
        msg.content,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [outboundMessages, prospectMap, campaignMap, platformFilter, statusFilter, searchQuery]);

  async function handleCopyMessage(msg) {
    await copyText(msg.content);
    setCopiedMsgId(msg.id);
    setTimeout(() => setCopiedMsgId(null), 1500);
    onNotify('success', 'Message copied to clipboard.');
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Daily Streak</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-100">{streakDays} days</div>
          <p className="mt-0.5 text-xs text-zinc-500">{sentToday} outbound sent today</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Sent</span>
            <Send className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-100">{stats.totalOutbound}</div>
          <p className="mt-0.5 text-xs text-zinc-500">Cold + follow-up messages</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Reply Rate</span>
            <MessageSquareReply className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-100">{stats.replyRate}%</div>
          <p className="mt-0.5 text-xs text-zinc-500">
            {stats.repliedCount} replied · {stats.hotCount} hot
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Calls Booked</span>
            <CalendarCheck className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-100">{stats.bookedCount}</div>
          <p className="mt-0.5 text-xs text-zinc-500">Converted pipeline</p>
        </div>
      </div>

      {/* Platform Breakdown */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-400">
          Outreach Volume by Platform
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PLATFORMS.map((p) => {
            const count = stats.byPlatform[p.id] || 0;
            const pct =
              stats.totalOutbound > 0 ? Math.round((count / stats.totalOutbound) * 100) : 0;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <PlatformBadge platform={p.id} size="xs" />
                  <span className="text-sm font-semibold text-zinc-100">{count}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full ${p.dotClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Searchable, Filterable Outbound Log */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Outreach History ({filteredLogs.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Audit every cold message sent across LinkedIn, Instagram, X, and Email.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                placeholder="Search lead, template, text..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-xl border border-zinc-700/80 bg-zinc-950 pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="sent">Sent</option>
              <option value="replied">Replied</option>
              <option value="booked">Booked</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
            No outbound outreach logs match your current filters.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredLogs.map((msg) => {
              const prospect = prospectMap[msg.prospect_id];
              const campaign = prospect ? campaignMap[prospect.campaign_id] : null;
              const isCopied = copiedMsgId === msg.id;

              return (
                <div
                  key={msg.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 transition hover:border-zinc-700"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-100">
                        {prospect?.name || 'Unknown Prospect'}
                      </span>
                      <PlatformBadge platform={msg.platform} size="xs" />
                      {prospect && <StatusBadge status={prospect.status} />}
                      {prospect && prospect.sentiment !== 'neutral' && (
                        <SentimentBadge sentiment={prospect.sentiment} />
                      )}
                      {campaign && (
                        <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                          Template: {campaign.name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="text-xs text-zinc-500"
                        title={new Date(msg.sent_at).toLocaleString()}
                      >
                        {formatRelativeTime(msg.sent_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {isCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
                    {msg.content}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
