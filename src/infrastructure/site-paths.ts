/**
 * Resolves the relative prefix back to the site root from the current pathname.
 * Root (`/`, `/domino-tournament-manager/`) uses `'./'`, while nested `/app/` pages use `'../'`.
 */
export function resolveSiteRootPrefix(pathname?: string): './' | '../' {
  const path =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  return /\/app(?:\/index\.html|\/)?$/.test(path) ? '../' : './';
}

export function resolvePublicAssetUrl(relativePath: string, pathname?: string): string {
  const clean = relativePath.replace(/^(?:\.\/|\/)+/, '');
  return `${resolveSiteRootPrefix(pathname)}${clean}`;
}
