export function DominoLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <img
      src="./icons/logo-128.png"
      alt=""
      aria-hidden="true"
      className={`object-contain ${className}`}
    />
  );
}
