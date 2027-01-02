/** The sign of a clan, the same everywhere: a guidon on its pole. Its tag says who it is, its cloth only helps. */
export const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

export const Pennant = ({ tag, color, large = false }: { tag: string; color: number; large?: boolean }) => (
  <svg class={large ? 'pennant pennant-large' : 'pennant'} viewBox="0 0 58 34" aria-hidden="true">
    <path d="M7 4h48l-7 11 7 11H7z" fill={hex(color)} />
    <path d="M7 21h44.8l3.2 5H7z" fill="#08212a" fill-opacity=".28" />
    <path d="M5 1v32" stroke="#9dbdb4" stroke-width="2.5" />
    <text x="28" y="19.5" text-anchor="middle" textLength={tag.length > 3 ? 38 : undefined} lengthAdjust="spacingAndGlyphs">{tag}</text>
  </svg>
);
