export function LogoMark({
  size = 38,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const radius = Math.round(size * 0.24);
  return (
    <img
      src="./images/eagle-mark.png"
      width={size}
      height={size}
      style={{ width: size, height: size, borderRadius: radius }}
      className={`logo-mark-img${className ? ` ${className}` : ''}`}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

export function LogoWord({ compact = false }: { compact?: boolean }) {
  return (
    <div className="logo-word" hidden={compact}>
      <strong>FLX</strong>
      <span>Client</span>
    </div>
  );
}
