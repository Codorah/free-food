import { useId } from 'react';

/** The « plat commun » symbol: one shared dish, two spoons dipping in together. Decorative. */
export default function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  const id = `brand-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" aria-hidden className={className} style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#bf3f06" />
          <stop offset="1" stopColor="#9a2e00" />
        </linearGradient>
      </defs>
      <rect x="10" y="10" width="236" height="236" rx="56" fill={`url(#${id})`} />
      <path d="M58 140 A70 44 0 0 1 198 140 Z" fill="#ffc885" />
      {[
        [98, -38],
        [158, 38],
      ].map(([x, angle]) => (
        <g key={x} transform={`translate(${x} 124) rotate(${angle})`} fill="#fdf5ee">
          <rect x="-8" y="-86" width="16" height="64" rx="8" />
          <ellipse cx="0" cy="-8" rx="21" ry="27" />
        </g>
      ))}
      <path d="M38 140 H218 A90 82 0 0 1 38 140 Z" fill="#fdf5ee" />
    </svg>
  );
}
