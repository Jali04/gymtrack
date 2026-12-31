// Der Link zur eigenen Musik. Die App öffnet ihn nur, sie meldet sich nirgends an und fragt nichts ab.
const KINDS = 'playlist|album|artist|track|show|episode';
const LINK = new RegExp(`^(?:https://)?open\\.spotify\\.com/(?:intl-[a-z-]+/)?(?:user/[^/?#\\s]+/)?(${KINDS})/([A-Za-z0-9]+)/?(?:[?#].*)?$`);
const URI = new RegExp(`^spotify:(?:user:[^:\\s]+:)?(${KINDS}):([A-Za-z0-9]+)$`);
const LIKED = /^(?:https:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?collection\/tracks\/?(?:[?#].*)?$/;

/**
 * Sauberer Link zu Spotify, sonst null. Er wird immer neu zusammengesetzt: So kommt nie eine fremde Adresse durch,
 * und die Kennung „si“, an der Spotify das Teilen erkennt, fällt weg.
 */
export function musicLink(text: string): string | null {
  const link = text.trim();
  if (LIKED.test(link)) return 'https://open.spotify.com/collection/tracks';
  const found = LINK.exec(link) ?? URI.exec(link);
  return found && `https://open.spotify.com/${found[1]}/${found[2]}`;
}
