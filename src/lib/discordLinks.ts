const DISCORD_JOURNAL_REGEX = /^https:\/\/(ptb\.|canary\.)?discord\.com\/channels\/(\d+)\/(\d+)(\/\d+)?$/;

export interface ParsedJournalLink {
  guildId: string;
  channelId: string;
  messageId: string | null;
  canonical: string;
  appUrl: string;
}

export function toDiscordWebUrl(guildId: string, channelId: string, messageId?: string | null): string {
  const base = `https://discord.com/channels/${guildId}/${channelId}`;
  return messageId ? `${base}/${messageId}` : base;
}

// Current Discord client scheme; discord://discord.com/channels/... is the legacy form if this ever breaks.
export function toDiscordAppUrl(guildId: string, channelId: string, messageId?: string | null): string {
  const base = `discord://-/channels/${guildId}/${channelId}`;
  return messageId ? `${base}/${messageId}` : base;
}

export function parseJournalUrl(raw: string | null | undefined): ParsedJournalLink | null {
  if (!raw) return null;
  const match = DISCORD_JOURNAL_REGEX.exec(raw.trim());
  if (!match) return null;
  const [, , guildId, channelId, messageId] = match;
  const normalizedMessageId = messageId ? messageId.slice(1) : null;
  return {
    guildId,
    channelId,
    messageId: normalizedMessageId,
    canonical: toDiscordWebUrl(guildId, channelId, normalizedMessageId),
    appUrl: toDiscordAppUrl(guildId, channelId, normalizedMessageId),
  };
}
