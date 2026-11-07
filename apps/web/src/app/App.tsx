import { useEffect, useState } from 'react';
import { bootstrap } from './bootstrap';
import { Shell } from './Shell';

export function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void bootstrap().finally(() => setReady(true));
  }, []);
  return ready ? (
    <Shell />
  ) : (
    <p className="hint" role="status">
      Opening your project…
    </p>
  );
}
