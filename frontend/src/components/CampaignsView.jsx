import { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { personalizePitch } from '../lib/api';
import { PLATFORMS } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { PlatformBadge, StatusBadge } from './Badges';

function parseBulkInput(rawText, defaultPlatform) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const validPlatforms = new Set(PLATFORMS.map((p) => p.id));

  return lines.map((line) => {
    const delimiter = line.includes('|') ? '|' : line.includes('\t') ? '\t' : ',';
    const parts = line.split(delimiter).map((p) => p.trim());
    const name = parts[0] || '';
    const handle_or_url = parts[1] || '';
    const maybePlatform = (parts[2] || '').toLowerCase();
    const hasExplicitPlatform = validPlatforms.has(maybePlatform);
    const platform = hasExplicitPlatform ? maybePlatform : defaultPlatform;
    const bio_context = hasExplicitPlatform
      ? parts.slice(3).join(' ').trim()
      : parts.slice(2).join(' ').trim();

    return { name, handle_or_url, platform, bio_context };
  });
}

export function CampaignsView({ campaigns, prospects, onNotify, onRefresh }) {
  const [selectedCampaignId, setSelectedCampaignId] = useState(null);
  const [editingCampaignId, setEditingCampaignId] = useState(null);

  // Campaign form state
  const [campName, setCampName] = useState('');
  const [campPlatform, setCampPlatform] = useState('linkedin');
  const [campPitch, setCampPitch] = useState('');
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Lead Feeder mode: single | bulk
  const [feederMode, setFeederMode] = useState('single');
  const [leadName, setLeadName] = useState('');
  const [leadUrl, setLeadUrl] = useState('');
  const [leadPlatformOverride, setLeadPlatformOverride] = useState('');
  const [leadBio, setLeadBio] = useState('');
  const [autoPersonalize, setAutoPersonalize] = useState(true);
  const [addingLead, setAddingLead] = useState(false);

  // Bulk import state
  const [bulkText, setBulkText] = useState('');
  const [bulkImporting, setBulkImporting] = useState(false);

  // Personalization progress
  const [personalizingIds, setPersonalizingIds] = useState(new Set());
  const [batchPersonalizing, setBatchPersonalizing] = useState(false);

  const effectiveCampaignId =
    selectedCampaignId === '' ? '' : selectedCampaignId || campaigns[0]?.id || '';

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.id === effectiveCampaignId) || null,
    [campaigns, effectiveCampaignId]
  );

  const leadPlatform = leadPlatformOverride || activeCampaign?.platform || 'linkedin';

  const campaignProspects = useMemo(() => {
    if (!effectiveCampaignId) return prospects;
    return prospects.filter((p) => p.campaign_id === effectiveCampaignId);
  }, [prospects, effectiveCampaignId]);

  const parsedBulkPreview = useMemo(
    () => parseBulkInput(bulkText, activeCampaign?.platform || 'linkedin'),
    [bulkText, activeCampaign]
  );

  function startEditCampaign(camp) {
    setEditingCampaignId(camp.id);
    setCampName(camp.name);
    setCampPlatform(camp.platform);
    setCampPitch(camp.base_pitch);
  }

  function resetCampaignForm() {
    setEditingCampaignId(null);
    setCampName('');
    setCampPlatform('linkedin');
    setCampPitch('');
  }

  async function handleSaveCampaign(e) {
    e.preventDefault();
    if (!supabase) return onNotify('error', 'Supabase is not configured.');
    if (!campName.trim() || !campPitch.trim()) {
      return onNotify('error', 'Campaign name and base pitch are required.');
    }

    setSavingCampaign(true);
    try {
      if (editingCampaignId) {
        const { error } = await supabase
          .from('campaigns')
          .update({
            name: campName.trim(),
            platform: campPlatform,
            base_pitch: campPitch.trim(),
          })
          .eq('id', editingCampaignId);

        if (error) throw error;
        onNotify('success', 'Campaign template updated.');
        resetCampaignForm();
      } else {
        const { data, error } = await supabase
          .from('campaigns')
          .insert({
            name: campName.trim(),
            platform: campPlatform,
            base_pitch: campPitch.trim(),
          })
          .select()
          .single();

        if (error) throw error;
        setSelectedCampaignId(data.id);
        setLeadPlatformOverride(data.platform);
        onNotify('success', `Campaign "${data.name}" created.`);
        resetCampaignForm();
      }
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message || 'Failed to save campaign.');
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleDeleteCampaign(campId) {
    if (!supabase) return;
    try {
      const { error } = await supabase.from('campaigns').delete().eq('id', campId);
      if (error) throw error;
      if (effectiveCampaignId === campId) {
        setSelectedCampaignId(null);
      }
      onNotify('success', 'Campaign deleted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err.message);
    }
  }

  async function runPersonalizeForProspect(prospect, campaignOverride = activeCampaign) {
    const basePitch = campaignOverride?.base_pitch || campPitch.trim();
    if (!basePitch) {
      onNotify('error', 'Select a campaign with a base pitch first.');
      return;
    }

    setPersonalizingIds((prev) => new Set(prev).add(prospect.id));
    try {
      await personalizePitch({
        prospect_id: prospect.id,
        base_pitch: basePitch,
        prospect_name: prospect.name,
        platform: prospect.platform,
        bio_context: prospect.bio_context || '',
      });
      await onRefresh();
    } catch (err) {
      onNotify('error', `AI Personalize failed for ${prospect.name}: ${err.message}`);
    } finally {
      setPersonalizingIds((prev) => {
        const next = new Set(prev);
        next.delete(prospect.id);
        return next;
      });
    }
  }

  async function handleAddSingleProspect(e) {
    e.preventDefault();
    if (!supabase) return onNotify('error', 'Supabase is not configured.');
    if (!leadName.trim() || !leadUrl.trim()) {
      return onNotify('error', 'Prospect name and profile handle/URL are required.');
    }

    setAddingLead(true);
    try {
      const { data: inserted, error } = await supabase
        .from('prospects')
        .insert({
          campaign_id: effectiveCampaignId || null,
          name: leadName.trim(),
          handle_or_url: leadUrl.trim(),
          platform: leadPlatform,
          bio_context: leadBio.trim(),
          status: 'queued',
          sentiment: 'neutral',
        })
        .select()
        .single();

      if (error) throw error;

      setLeadName('');
      setLeadUrl('');
      setLeadBio('');

      if (autoPersonalize && activeCampaign?.base_pitch) {
        onNotify('info', `Added ${inserted.name}. Generating AI icebreaker...`);
        await runPersonalizeForProspect(inserted, activeCampaign);
        onNotify('success', `${inserted.name} personalized and ready in Action Queue.`);
      } else {
        onNotify('success', `${inserted.name} added to queue.`);
        await onRefresh();
      }
    } catch (err) {
      onNotify('error', err.message || 'Failed to add prospect.');
    } finally {
      setAddingLead(false);
    }
  }

  async function handleBulkImport() {
    if (!supabase) return onNotify('error', 'Supabase is not configured.');
    const validRows = parsedBulkPreview.filter((r) => r.name && r.handle_or_url);
    if (validRows.length === 0) {
      return onNotify('error', 'Enter at least one valid row: Name | Profile URL | Platform | Bio');
    }

    setBulkImporting(true);
    try {
      const rowsToInsert = validRows.map((r) => ({
        campaign_id: effectiveCampaignId || null,
        name: r.name,
        handle_or_url: r.handle_or_url,
        platform: r.platform,
        bio_context: r.bio_context,
        status: 'queued',
        sentiment: 'neutral',
      }));

      const { data: inserted, error } = await supabase
        .from('prospects')
        .insert(rowsToInsert)
        .select();

      if (error) throw error;
      setBulkText('');
      onNotify('success', `Imported ${inserted.length} prospects.`);

      if (autoPersonalize && activeCampaign?.base_pitch) {
        for (const p of inserted) {
          await runPersonalizeForProspect(p, activeCampaign);
        }
        onNotify('success', `AI personalized all ${inserted.length} imported prospects.`);
      } else {
        await onRefresh();
      }
    } catch (err) {
      onNotify('error', err.message || 'Bulk import failed.');
    } finally {
      setBulkImporting(false);
    }
  }

  async function handlePersonalizeAllQueued() {
    if (!activeCampaign) {
      return onNotify('error', 'Select a campaign first.');
    }
    const targets = campaignProspects.filter(
      (p) => p.status === 'queued' && !p.personalized_pitch
    );
    if (targets.length === 0) {
      return onNotify('info', 'All queued prospects in this campaign already have personalized pitches.');
    }

    setBatchPersonalizing(true);
    try {
      for (const prospect of targets) {
        await runPersonalizeForProspect(prospect, activeCampaign);
      }
      onNotify('success', `Personalized ${targets.length} queued prospects.`);
    } finally {
      setBatchPersonalizing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Grid: Campaign Templates + Lead Feeder */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Campaign Templates */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">Campaign Templates</h2>
              <p className="text-xs text-zinc-400">
                Base pitch templates rewritten uniquely per lead by AI.
              </p>
            </div>
            {editingCampaignId && (
              <button
                type="button"
                onClick={resetCampaignForm}
                className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSaveCampaign} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Campaign name (e.g. SaaS Founders Q4)"
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                className="sm:col-span-2 rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <select
                value={campPlatform}
                onChange={(e) => setCampPlatform(e.target.value)}
                className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                {PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={4}
              placeholder="Write your core cold pitch here. AI will prepend a bespoke 1-line hook and subtly rephrase each message to avoid spam filters..."
              value={campPitch}
              onChange={(e) => setCampPitch(e.target.value)}
              className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={savingCampaign}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
            >
              {savingCampaign ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : editingCampaignId ? (
                <Check className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {editingCampaignId ? 'Update Campaign Template' : 'Create Campaign Template'}
            </button>
          </form>

          {/* Saved Campaigns List */}
          <div className="mt-5 space-y-2">
            <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">
              Active Campaigns ({campaigns.length})
            </div>
            {campaigns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                No campaigns yet. Create your first template above.
              </div>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {campaigns.map((camp) => {
                  const isSelected = camp.id === effectiveCampaignId;
                  return (
                    <div
                      key={camp.id}
                      onClick={() => {
                        setSelectedCampaignId(camp.id);
                        setLeadPlatformOverride(camp.platform);
                      }}
                      className={`group flex items-start justify-between gap-2 rounded-xl border p-3 transition cursor-pointer ${
                        isSelected
                          ? 'border-indigo-500/60 bg-indigo-500/10'
                          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-zinc-100">
                            {camp.name}
                          </span>
                          <PlatformBadge platform={camp.platform} size="xs" />
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                          {camp.base_pitch}
                        </p>
                      </div>
                      <div
                        className="flex shrink-0 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => startEditCampaign(camp)}
                          title="Edit template"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCampaign(camp.id)}
                          title="Delete campaign"
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Lead Feeder */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-100">Lead Feeder</h2>
              <p className="text-xs text-zinc-400">
                {activeCampaign
                  ? `Feeding into "${activeCampaign.name}"`
                  : 'Select or create a campaign to link new prospects'}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => setFeederMode('single')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  feederMode === 'single'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Single Lead
              </button>
              <button
                type="button"
                onClick={() => setFeederMode('bulk')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  feederMode === 'bulk'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Bulk Import
              </button>
            </div>
          </div>

          {/* Campaign selector + Auto-personalize toggle */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-zinc-400">Target Campaign:</span>
              <select
                value={effectiveCampaignId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCampaignId(nextId);
                  const found = campaigns.find((c) => c.id === nextId);
                  if (found) setLeadPlatformOverride(found.platform);
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">(No campaign)</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.platform})
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPersonalize}
                onChange={(e) => setAutoPersonalize(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-indigo-500"
              />
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Auto-personalize with AI on add
            </label>
          </div>

          {feederMode === 'single' ? (
            <form onSubmit={handleAddSingleProspect} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Prospect Name (e.g. Sarah Chen)"
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Profile URL or @handle"
                  value={leadUrl}
                  onChange={(e) => setLeadUrl(e.target.value)}
                  className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <select
                  value={leadPlatform}
                  onChange={(e) => setLeadPlatformOverride(e.target.value)}
                  className="rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={4}
                placeholder="Paste bio, recent post, podcast quote, or company context so AI crafts a real 1-line icebreaker..."
                value={leadBio}
                onChange={(e) => setLeadBio(e.target.value)}
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />

              <button
                type="submit"
                disabled={addingLead}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
              >
                {addingLead ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {addingLead ? 'Adding & Personalizing...' : 'Add Prospect to Queue'}
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 text-xs text-zinc-400">
                Format one prospect per line using <code className="text-indigo-300">|</code> or{' '}
                <code className="text-indigo-300">,</code>:{' '}
                <span className="text-zinc-200">
                  Name | Profile URL or @handle | Platform (optional) | Bio/Context
                </span>
              </div>
              <textarea
                rows={5}
                placeholder={`Alex Rivera | https://linkedin.com/in/alexrivera | linkedin | Scaling B2B fintech ops, just hired 3 SDRs\nMaya Patel | @mayabuilds | x | Bootstrapping AI devtool, tweeted about cold outreach`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950 px-3 py-2.5 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400">
                  {parsedBulkPreview.filter((r) => r.name && r.handle_or_url).length} valid leads
                  detected
                </span>
                <button
                  type="button"
                  disabled={bulkImporting}
                  onClick={handleBulkImport}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {bulkImporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {bulkImporting ? 'Importing...' : 'Import & Queue Leads'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom: Campaign Prospects & Personalization Trigger */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              {activeCampaign ? `${activeCampaign.name} — Leads` : 'All Leads'} (
              {campaignProspects.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Generate or regenerate anti-spam AI pitches before sending in the Action Queue.
            </p>
          </div>
          <button
            type="button"
            onClick={handlePersonalizeAllQueued}
            disabled={batchPersonalizing || !activeCampaign}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-50 cursor-pointer"
          >
            {batchPersonalizing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
            )}
            Personalize All Unpitched
          </button>
        </div>

        {campaignProspects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">
            No leads in this campaign yet. Add one above to get started.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {campaignProspects.map((prospect) => {
              const isBusy = personalizingIds.has(prospect.id);
              return (
                <div
                  key={prospect.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-zinc-100">{prospect.name}</span>
                        <PlatformBadge platform={prospect.platform} size="xs" />
                      </div>
                      <StatusBadge status={prospect.status} />
                    </div>
                    <p className="truncate text-xs text-zinc-400">{prospect.handle_or_url}</p>
                    {prospect.bio_context && (
                      <p className="line-clamp-2 text-xs text-zinc-400">
                        <span className="text-zinc-500">Context:</span> {prospect.bio_context}
                      </p>
                    )}
                    {prospect.personalized_pitch ? (
                      <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-2.5 text-xs text-zinc-200 whitespace-pre-wrap">
                        {prospect.personalized_pitch}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-zinc-800 p-2.5 text-xs text-zinc-500">
                        Not yet personalized by AI.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runPersonalizeForProspect(prospect)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-indigo-500/50 hover:text-indigo-200 disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                      )}
                      {prospect.personalized_pitch ? 'Regenerate AI Pitch' : 'Personalize with AI'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
