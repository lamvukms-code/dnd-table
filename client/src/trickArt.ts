import { useEffect, useState } from 'react';

/**
 * Pictures of trick weapons, one per form, cut from the campaign's own art. They live only in the
 * git-ignored `/art/trick/` folder with an `index.json` of `{ "<weapon name>": ["<form 0>", "<form 1>"] }`;
 * with no folder there are simply no pictures (the switch still animates, just without art).
 */
type TrickArt = Map<string, [string, string]>;

let art: TrickArt | null = null;
let loading: Promise<TrickArt> | null = null;
const FILE = /^[\w.-]+\.(webp|png|jpe?g)$/i;

export function loadTrickArt(): Promise<TrickArt> {
  loading ??= fetch('/art/trick/index.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((data: Record<string, unknown>) => {
      const out: TrickArt = new Map();
      for (const [name, files] of Object.entries(data ?? {})) {
        if (!Array.isArray(files) || files.length !== 2 || !files.every((f) => typeof f === 'string' && FILE.test(f))) continue;
        const urls = files.map((f) => `/art/trick/${f}`) as [string, string];
        out.set(name, urls);
        for (const u of new Set(urls)) {
          const img = new Image();
          img.decoding = 'async';
          img.src = u;
        }
      }
      art = out;
      return out;
    });
  return loading;
}

/** The two form pictures of a trick weapon, by its name (undefined while loading or when there are none). */
export function trickArtOf(name: string | undefined): [string, string] | undefined {
  return name ? art?.get(name) : undefined;
}

export function useTrickArt(): (name: string | undefined) => [string, string] | undefined {
  const [, setReady] = useState(!!art);
  useEffect(() => {
    if (!art) void loadTrickArt().then(() => setReady(true));
  }, []);
  return trickArtOf;
}
