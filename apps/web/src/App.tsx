import { useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/engine.ts';
import Hud from './ui/Hud.tsx';

/**
 * Milestone 5 shell: full-viewport 3D scene driven by the GameEngine,
 * with the React HUD overlaid. The engine owns the fixed-timestep loop;
 * React only presents HUD state (useSyncExternalStore in Hud).
 */
export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const e = new GameEngine(mount);
    e.start();
    setEngine(e);
    return () => {
      e.dispose();
      setEngine(null);
    };
  }, []);

  return (
    <div className="app">
      <div className="scene-mount" data-testid="game-canvas" ref={mountRef} />
      <div className="hud-layer">{engine && <Hud engine={engine} />}</div>
    </div>
  );
}
