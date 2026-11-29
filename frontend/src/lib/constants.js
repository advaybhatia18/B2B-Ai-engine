export const PLATFORMS = [
  {
    id: 'linkedin',
    label: 'LinkedIn',
    short: 'LI',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dotClass: 'bg-sky-400',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    short: 'IG',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
    dotClass: 'bg-pink-400',
  },
  {
    id: 'x',
    label: 'X',
    short: 'X',
    badgeClass: 'bg-zinc-200/10 text-zinc-200 border-zinc-500/40',
    dotClass: 'bg-zinc-300',
  },
  {
    id: 'email',
    label: 'Email',
    short: 'Email',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dotClass: 'bg-amber-400',
  },
];

export const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

export const STATUS_META = {
  queued: { label: 'Queued', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  sent: { label: 'Sent', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  replied: { label: 'Replied', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  booked: { label: 'Booked', cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  archived: { label: 'Archived', cls: 'bg-zinc-700/40 text-zinc-400 border-zinc-600/40' },
};

export const SENTIMENT_META = {
  hot: { label: 'Hot', emoji: '🔥', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  skeptical: {
    label: 'Skeptical',
    emoji: '🤔',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  not_interested: {
    label: 'Not Interested',
    emoji: '🧊',
    cls: 'bg-zinc-700/40 text-zinc-400 border-zinc-600/40',
  },
  neutral: {
    label: 'Neutral',
    emoji: '💬',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
};

/**
 * Normalizes handles or URLs into a clickable social/email destination.
 */
export function buildProfileUrl(platform, handleOrUrl) {
  const raw = String(handleOrUrl || '').trim();
  if (!raw) return '#';

  if (/^https?:\/\//i.test(raw) || raw.startsWith('mailto:')) {
    return raw;
  }

  const cleanHandle = raw.replace(/^@+/, '');
  switch (platform) {
    case 'linkedin':
      return cleanHandle.includes('linkedin.com')
        ? `https://${cleanHandle}`
        : `https://www.linkedin.com/in/${cleanHandle}`;
    case 'instagram':
      return cleanHandle.includes('instagram.com')
        ? `https://${cleanHandle}`
        : `https://www.instagram.com/${cleanHandle}/`;
    case 'x':
      return cleanHandle.includes('x.com') || cleanHandle.includes('twitter.com')
        ? `https://${cleanHandle}`
        : `https://x.com/${cleanHandle}`;
    case 'email':
      return `mailto:${raw}`;
    default:
      return `https://${raw}`;
  }
}

/**
 * Copies text to clipboard with a textarea fallback for older mobile browsers.
 */
export async function copyText(text) {
  if (!text) return false;
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  return ok;
}

/**
 * Converts a written reply suggestion into a natural 15-second spoken voice-note script
 * when a dedicated voice_script wasn't pre-generated.
 */
export function toVoiceNoteScript(text, prospectName = '') {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const firstName = prospectName ? prospectName.split(' ')[0] : '';
  const opener = firstName ? `Hey ${firstName}, quick voice note — ` : 'Hey, quick voice note — ';
  const body = clean
    .replace(/\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^(hi|hey|hello)\s+[^,]+,?\s*/i, '');
  return `${opener}${body.charAt(0).toLowerCase()}${body.slice(1)}`;
}

/**
 * Computes consecutive daily outbound streak and today's outbound count.
 */
export function computeOutreachMetrics(messages = []) {
  const outbound = messages.filter((m) => m.direction === 'outbound');
  const dayKeys = new Set(
    outbound
      .filter((m) => m.sent_at)
      .map((m) => {
        const d = new Date(m.sent_at);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
          d.getDate()
        ).padStart(2, '0')}`;
      })
  );

  const toKey = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate()
    ).padStart(2, '0')}`;

  const today = new Date();
  const todayKey = toKey(today);
  const sentToday = outbound.filter((m) => m.sent_at && toKey(new Date(m.sent_at)) === todayKey).length;

  let streak = 0;
  const cursor = new Date(today);
  if (!dayKeys.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dayKeys.has(toKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    totalOutbound: outbound.length,
    sentToday,
    streakDays: streak,
  };
}

export function formatRelativeTime(iso) {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
