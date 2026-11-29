import {
  BarChart3,
  Bell,
  BellRing,
  Flame,
  Inbox,
  Layers,
  Loader2,
  Send,
  Zap,
} from 'lucide-react';

const NAV_TABS = [
  { id: 'campaigns', label: 'Campaigns & Feeder', shortLabel: 'Feeder', icon: Layers },
  { id: 'queue', label: 'Action Queue', shortLabel: 'Queue', icon: Send },
  { id: 'inbox', label: 'Reply Co-Pilot', shortLabel: 'Inbox', icon: Inbox },
  { id: 'history', label: 'History & Analytics', shortLabel: 'History', icon: BarChart3 },
];

export function Header({
  activeTab,
  onTabChange,
  counts,
  streakDays,
  sentToday,
  realtimeConnected,
  pushState,
  pushLoading,
  onEnablePush,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
                  B2B AI Engine
                </h1>
                <span
                  title={realtimeConnected ? 'Supabase Realtime connected' : 'Connecting...'}
                  className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    realtimeConnected
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                    }`}
                  />
                  {realtimeConnected ? 'Live Sync' : 'Offline'}
                </span>
              </div>
              <p className="hidden text-xs text-zinc-400 sm:block">
                Prospecting &amp; Reply Automation
              </p>
            </div>
          </div>

          {/* Right controls: Streak + Push Alerts button */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-300"
              title={`${sentToday} sent today`}
            >
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              <span>{streakDays}d</span>
              <span className="hidden md:inline text-amber-300/80">
                Streak · {sentToday} today
              </span>
            </div>

            <button
              type="button"
              onClick={onEnablePush}
              disabled={pushLoading}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-60 ${
                pushState.subscribed
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
              }`}
            >
              {pushLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : pushState.subscribed ? (
                <BellRing className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Bell className="h-3.5 w-3.5 text-indigo-300" />
              )}
              <span className="hidden sm:inline">
                {pushState.subscribed
                  ? `Push Active (${pushState.deviceName || 'Device'})`
                  : 'Enable Push Alerts (This Device)'}
              </span>
              <span className="sm:hidden">
                {pushState.subscribed ? 'Push On' : 'Enable Push'}
              </span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="-mb-px flex gap-1 overflow-x-auto pb-0 sm:gap-2" aria-label="Main Tabs">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badgeCount =
              tab.id === 'queue'
                ? counts.queued
                : tab.id === 'inbox'
                  ? counts.replied
                  : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`group inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition cursor-pointer sm:px-4 sm:text-sm ${
                  isActive
                    ? 'border-indigo-500 text-zinc-100'
                    : 'border-transparent text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-indigo-400' : 'text-zinc-500 group-hover:text-zinc-300'
                  }`}
                />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {badgeCount !== null && badgeCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                      tab.id === 'inbox'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-indigo-500/20 text-indigo-300'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
