import { useEffect, useState } from 'react';
import type { HealthStatus } from '@hush/shared';

export function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  useEffect(() => {
    void fetch('/api/health')
      .then((r) => r.json() as Promise<HealthStatus>)
      .then(setHealth);
  }, []);
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="font-display text-3xl font-semibold">Hush</h1>
      <p className="mt-2 text-muted">
        {health ? `yt-dlp ${health.ytdlp.version ?? 'missing'} · deno ${health.deno.version ?? 'missing'}` : 'Checking…'}
      </p>
    </main>
  );
}
