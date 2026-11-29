import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { ActionQueueView } from './components/ActionQueueView';
import { CampaignsView } from './components/CampaignsView';
import { Header } from './components/Header';
import { HistoryAnalyticsView } from './components/HistoryAnalyticsView';
import { ReplyCopilotView } from './components/ReplyCopilotView';
import { computeOutreachMetrics } from './lib/constants';
import {
  enablePushAlerts,
  getPushSubscriptionState,
  registerServiceWorker,
} from './lib/push';
import { isSupabaseConfigured, supabase } from './lib/supabase';

function getInitialNavigation() {
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab');
  const prospectParam = params.get('prospectId');
  const initialProspect = prospectParam || null;
  let initialTab = 'campaigns';

  if (tabParam && ['campaigns', 'queue', 'inbox', 'history'].includes(tabParam)) {
    initialTab = tabParam;
  }
  if (initialProspect) {
    initialTab = 'inbox';
  }
  return { initialTab, initialProspect };
}

function App() {
  const [{ initialTab, initialProspect }] = useState(getInitialNavigation);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedProspectId, setSelectedProspectId] = useState(initialProspect);

  const [campaigns, setCampaigns] = useState([]);
  const [prospects, setProspects] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loadingData, setLoadingData] = useState(isSupabaseConfigured);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const [pushState, setPushState] = useState({
    supported: true,
    permission: 'default',
    subscribed: false,
    deviceName: '',
  });
  const [pushLoading, setPushLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Register Service Worker + listen for notificationclick postMessage
  useEffect(() => {
    registerServiceWorker().catch((err) => {
      console.warn('Service worker registration skipped:', err?.message || err);
    });
    getPushSubscriptionState().then(setPushState).catch(() => {});

    if ('serviceWorker' in navigator) {
      const handleSwMessage = (event) => {
        if (event.data?.type === 'OPEN_PROSPECT_THREAD') {
          setActiveTab('inbox');
          if (event.data.prospectId) {
            setSelectedProspectId(event.data.prospectId);
          }
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
    return undefined;
  }, []);

  const fetchAllData = useCallback(async () => {
    if (!supabase) {
      setLoadingData(false);
      return;
    }

    try {
      const [campRes, prospRes, msgRes] = await Promise.all([
        supabase.from('campaigns').select('*').order('created_at', { ascending: false }),
        supabase.from('prospects').select('*').order('created_at', { ascending: false }),
        supabase.from('messages').select('*').order('sent_at', { ascending: true }),
      ]);

      if (campRes.error) throw campRes.error;
      if (prospRes.error) throw prospRes.error;
      if (msgRes.error) throw msgRes.error;

      setCampaigns(campRes.data || []);
      setProspects(prospRes.data || []);
      setMessages(msgRes.data || []);
    } catch (err) {
      notify('error', `Database sync error: ${err.message}`);
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    Promise.all([
      supabase.from('campaigns').select('*').order('created_at', { ascending: false }),
      supabase.from('prospects').select('*').order('created_at', { ascending: false }),
      supabase.from('messages').select('*').order('sent_at', { ascending: true }),
    ])
      .then(([campRes, prospRes, msgRes]) => {
        if (!active) return;
        if (campRes.error) throw campRes.error;
        if (prospRes.error) throw prospRes.error;
        if (msgRes.error) throw msgRes.error;
        setCampaigns(campRes.data || []);
        setProspects(prospRes.data || []);
        setMessages(msgRes.data || []);
      })
      .catch((err) => {
        if (active) notify('error', `Database sync error: ${err.message}`);
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [notify]);

  // Supabase Realtime listeners on prospects and messages
  useEffect(() => {
    if (!supabase) return undefined;

    const channel = supabase
      .channel('b2b-ai-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prospects' },
        (payload) => {
          setProspects((prev) => {
            if (payload.eventType === 'INSERT') {
              if (prev.some((p) => p.id === payload.new.id)) return prev;
              return [payload.new, ...prev];
            }
            if (payload.eventType === 'UPDATE') {
              return prev.map((p) => (p.id === payload.new.id ? payload.new : p));
            }
            if (payload.eventType === 'DELETE') {
              return prev.filter((p) => p.id !== payload.old.id);
            }
            return prev;
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          setMessages((prev) => {
            if (payload.eventType === 'INSERT') {
              if (prev.some((m) => m.id === payload.new.id)) return prev;
              return [...prev, payload.new];
            }
            if (payload.eventType === 'UPDATE') {
              return prev.map((m) => (m.id === payload.new.id ? payload.new : m));
            }
            if (payload.eventType === 'DELETE') {
              return prev.filter((m) => m.id !== payload.old.id);
            }
            return prev;
          });
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function handleEnablePush() {
    setPushLoading(true);
    try {
      const { deviceName } = await enablePushAlerts();
      const refreshed = await getPushSubscriptionState();
      setPushState(refreshed);
      notify('success', `Push alerts enabled for ${deviceName}!`);
    } catch (err) {
      notify('error', err.message || 'Could not enable push notifications.');
    } finally {
      setPushLoading(false);
    }
  }

  const counts = useMemo(
    () => ({
      queued: prospects.filter((p) => p.status === 'queued').length,
      replied: prospects.filter((p) => p.status === 'replied').length,
    }),
    [prospects]
  );

  const outreachMetrics = useMemo(() => computeOutreachMetrics(messages), [messages]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        counts={counts}
        streakDays={outreachMetrics.streakDays}
        sentToday={outreachMetrics.sentToday}
        realtimeConnected={realtimeConnected}
        pushState={pushState}
        pushLoading={pushLoading}
        onEnablePush={handleEnablePush}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {!isSupabaseConfigured && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold">Supabase environment variables missing</p>
              <p className="mt-1 text-xs text-amber-200/80">
                Copy <code className="rounded bg-zinc-900 px-1.5 py-0.5">frontend/.env.example</code>{' '}
                to <code className="rounded bg-zinc-900 px-1.5 py-0.5">frontend/.env</code> and set{' '}
                <code className="rounded bg-zinc-900 px-1.5 py-0.5">VITE_SUPABASE_URL</code>,{' '}
                <code className="rounded bg-zinc-900 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code>,{' '}
                <code className="rounded bg-zinc-900 px-1.5 py-0.5">VITE_BACKEND_URL</code>, and{' '}
                <code className="rounded bg-zinc-900 px-1.5 py-0.5">VITE_VAPID_PUBLIC_KEY</code>.
              </p>
            </div>
          </div>
        )}

        {loadingData ? (
          <div className="flex flex-col items-center justify-center py-24 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
            <p className="mt-3 text-sm">Syncing prospects &amp; live inbox...</p>
          </div>
        ) : (
          <>
            {activeTab === 'campaigns' && (
              <CampaignsView
                campaigns={campaigns}
                prospects={prospects}
                onNotify={notify}
                onRefresh={fetchAllData}
              />
            )}

            {activeTab === 'queue' && (
              <ActionQueueView
                prospects={prospects}
                campaigns={campaigns}
                onNotify={notify}
                onRefresh={fetchAllData}
              />
            )}

            {activeTab === 'inbox' && (
              <ReplyCopilotView
                prospects={prospects}
                messages={messages}
                selectedProspectId={selectedProspectId}
                onSelectProspect={setSelectedProspectId}
                onNotify={notify}
                onRefresh={fetchAllData}
              />
            )}

            {activeTab === 'history' && (
              <HistoryAnalyticsView
                prospects={prospects}
                campaigns={campaigns}
                messages={messages}
                streakDays={outreachMetrics.streakDays}
                sentToday={outreachMetrics.sentToday}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-2.5 rounded-2xl border border-zinc-700/80 bg-zinc-900/95 px-4 py-3 text-xs text-zinc-100 shadow-2xl backdrop-blur-md">
          {toast.type === 'error' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          ) : toast.type === 'info' ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
