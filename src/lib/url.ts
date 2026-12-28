const base = import.meta.env.BASE_URL.replace(/\/$/, '');
/** A path inside the site, with the folder the site is served from in front. */
export const to = (path: string): string => `${base}${path}`;
