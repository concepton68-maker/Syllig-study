'use client';
import { useState } from 'react';
export function CopyUrl({ url }: { url: string }) {
  const [ok, setOk] = useState(false);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <code className="rounded-lg bg-soft px-3 py-2 text-[15px] select-all" data-mcp-url>{url}</code>
      <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(url).then(() => setOk(true)).catch(() => null)}>{ok ? 'Copié ✓' : 'Copier'}</button>
    </span>
  );
}
