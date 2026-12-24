/**
 * What the login service, yesid.login, accepts. It owns these rules and enforces them. They are repeated here so a site's
 * build refuses what an owner's save would, and exported so the service can test that both sides match.
 */
export const LOGIN_RULES = {
  /** Site names the service keeps for its own pages. */
  reserved: ['auth', 'api', 'admin', 'login', 'editor', 'account', 'privacy', 'terms', 'legal', 'relay', 'oauth'],
  slug: /^[a-z0-9][a-z0-9.-]{0,62}$/,
  /** The only paths it saves, from the repository root. */
  paths: {
    file: /^src\/lib\/content\/[\w.-]+\.json$/,
    entry: /^src\/lib\/content\/[a-z][a-z0-9-]*\/[\w.~-]+\.md$/,
    upload: /^static\/images\/uploads\/[\w~-]+\.(webp|png|jpe?g|avif)$/
  }
} as const;

export const isSiteSlug = (slug: string): boolean =>
  typeof slug === 'string' && LOGIN_RULES.slug.test(slug) && !(LOGIN_RULES.reserved as readonly string[]).includes(slug);
