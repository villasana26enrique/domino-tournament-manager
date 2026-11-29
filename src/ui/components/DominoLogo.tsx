import { resolvePublicAssetUrl } from '../../infrastructure/site-paths.js';

export function DominoLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <img
      src={resolvePublicAssetUrl('icons/logo-128.png')}
      alt=""
      aria-hidden="true"
      className={`object-contain ${className}`}
    />
  );
}
