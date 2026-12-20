// Turns a pasted link into something the TV knows how to play.
// Shared by the room server (which only ever broadcasts links it recognised)
// and the client (which checks a link before sending it).

export const MEDIA_KINDS = ['youtube', 'vimeo', 'twitch', 'twitch-vod', 'file'];

const FILE_EXTENSIONS = /\.(mp4|m4v|webm|ogv|ogg|mov)$/i;
const MAX_URL_LENGTH = 600;

/** "90", "90s", "1m30s", "1h2m3s" -> seconds. Anything else -> 0. */
export function parseTime(value) {
  if (typeof value !== 'string' || !value) return 0;
  if (/^\d+(\.\d+)?s?$/.test(value)) return Math.floor(parseFloat(value));
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!m || !m[0]) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

const host = (url) => url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');

/**
 * @param {unknown} input  whatever was pasted
 * @returns {{ kind: string, id: string, url: string, start: number, live: boolean, h?: string } | null}
 */
export function parseMedia(input) {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  if (!text || text.length > MAX_URL_LENGTH) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;

  const h = host(url);
  const parts = url.pathname.split('/').filter(Boolean);
  const q = url.searchParams;

  // --- YouTube
  if (h === 'youtube.com' || h === 'youtube-nocookie.com' || h === 'youtu.be') {
    let id = '';
    if (h === 'youtu.be') id = parts[0] ?? '';
    else if (parts[0] === 'watch') id = q.get('v') ?? '';
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) id = parts[1] ?? '';
    if (!/^[\w-]{11}$/.test(id)) return null;
    const start = parseTime(q.get('t') ?? q.get('start') ?? '');
    return { kind: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}`, start, live: false };
  }

  // --- Vimeo (an unlisted video carries a hash: vimeo.com/123/abcdef or ?h=abcdef)
  if (h === 'vimeo.com' || h === 'player.vimeo.com') {
    const at = parts.findIndex((p) => /^\d{5,12}$/.test(p));
    if (at < 0) return null;
    const id = parts[at];
    const hash = q.get('h') ?? parts[at + 1] ?? '';
    const safeHash = /^[0-9a-f]{6,16}$/i.test(hash) ? hash.toLowerCase() : '';
    const start = parseTime(url.hash.startsWith('#t=') ? url.hash.slice(3) : '');
    return {
      kind: 'vimeo',
      id,
      ...(safeHash ? { h: safeHash } : {}),
      url: `https://vimeo.com/${id}${safeHash ? `/${safeHash}` : ''}`,
      start,
      live: false,
    };
  }

  // --- Twitch: a live channel, or a past broadcast
  if (h === 'twitch.tv' || h === 'player.twitch.tv') {
    const video = parts[0] === 'videos' ? parts[1] : q.get('video');
    if (video) {
      const id = video.replace(/^v/, '');
      if (!/^\d{5,14}$/.test(id)) return null;
      return { kind: 'twitch-vod', id, url: `https://www.twitch.tv/videos/${id}`, start: parseTime(q.get('t') ?? ''), live: false };
    }
    const channel = (q.get('channel') ?? parts[0] ?? '').toLowerCase();
    if (parts.length > 1 || !/^[a-z0-9_]{3,25}$/.test(channel)) return null;
    if (['directory', 'videos', 'settings', 'downloads', 'p', 'search'].includes(channel)) return null;
    return { kind: 'twitch', id: channel, url: `https://www.twitch.tv/${channel}`, start: 0, live: true };
  }

  // --- A plain video file
  if (FILE_EXTENSIONS.test(url.pathname)) {
    const start = parseTime(url.hash.startsWith('#t=') ? url.hash.slice(3) : '');
    url.hash = '';
    return { kind: 'file', id: url.href, url: url.href, start, live: false };
  }

  return null;
}

/** Something short to show when a title is not known yet. */
export function mediaLabel(item) {
  switch (item?.kind) {
    case 'youtube':
      return 'A YouTube video';
    case 'vimeo':
      return 'A Vimeo video';
    case 'twitch':
      return `${item.id} on Twitch`;
    case 'twitch-vod':
      return 'A Twitch broadcast';
    case 'file': {
      try {
        const name = decodeURIComponent(new URL(item.url).pathname.split('/').pop() ?? '');
        return name.replace(FILE_EXTENSIONS, '').replace(/[_-]+/g, ' ').trim() || 'A video';
      } catch {
        return 'A video';
      }
    }
    default:
      return 'A video';
  }
}
