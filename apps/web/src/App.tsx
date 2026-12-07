import { useEffect, useRef } from 'react';
import { createPlaceholderScene } from './scene/placeholder-scene.ts';

/**
 * Milestone 1 shell: renders the project shell plus a placeholder 3D scene.
 * Replaced by the playable prototype in Milestone 5 (see docs/roadmap.md).
 */
export function App() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    return createPlaceholderScene(mount);
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>
          EXTREME <span>SKI JUMPING</span>
        </h1>
        <p className="tagline">Master the flight. Survive the landing.</p>
      </header>
      <div className="scene-mount" ref={mountRef} />
      <footer className="app-footer">
        <span className="status-pill">Prototype — Phase 0 foundations</span>
      </footer>
    </div>
  );
}
