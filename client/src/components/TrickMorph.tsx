/**
 * A trick weapon's picture changing form: the old form twists away and fades while the new one
 * swings in, with a flash between. With `play` off (or no old picture) it is just the current form.
 * The art is cut out of its background (transparent), with a soft shadow to lift it off the map.
 */
export function TrickMorph({ from, to, play, size, className = '' }: { from?: string; to: string; play: boolean; size: number; className?: string }) {
  const morph = play && !!from && from !== to;
  return (
    <span className={`trick-morph ${morph ? 'play' : ''} ${play ? 'flash' : ''} ${className}`} style={{ width: size, height: size }} aria-hidden>
      {morph && <img className="tm-old" src={from} alt="" draggable={false} />}
      <img className="tm-new" src={to} alt="" draggable={false} />
    </span>
  );
}
