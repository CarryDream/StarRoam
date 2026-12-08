import { useCallback, useState } from 'react';
import { ErrorBoundary } from '@/app/components/ErrorBoundary';
import { AssetShowcasePage } from '@/app/pages/AssetShowcasePage';
import { GamePage, type GamePageProps } from '@/app/pages/GamePage';
import type { AssetShowcasePreset } from '@/game/core';

function readShowcasePreset(): AssetShowcasePreset | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const param = new URLSearchParams(window.location.search).get('showcase');
  if (param === 'ball' || param === 'skins' || param === 'board') {
    return param;
  }
  if (param === '1' || param === 'true') {
    return 'board';
  }
  return null;
}

function syncShowcaseQuery(preset: AssetShowcasePreset | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  const url = new URL(window.location.href);
  if (preset) {
    url.searchParams.set('showcase', preset);
  } else {
    url.searchParams.delete('showcase');
  }
  window.history.replaceState(null, '', url.toString());
}

export function App(props: GamePageProps = {}) {
  const [showcasePreset, setShowcasePreset] = useState<AssetShowcasePreset | null>(() =>
    readShowcasePreset(),
  );

  const handleSelectShowcase = useCallback((next: AssetShowcasePreset | null) => {
    setShowcasePreset(next);
    syncShowcaseQuery(next);
  }, []);

  return (
    <ErrorBoundary>
      {showcasePreset ? (
        <AssetShowcasePage
          preset={showcasePreset}
          onChangePreset={(next) => handleSelectShowcase(next)}
          onExit={() => handleSelectShowcase(null)}
        />
      ) : (
        <GamePage {...props} onOpenShowcase={() => handleSelectShowcase('board')} />
      )}
    </ErrorBoundary>
  );
}

export default App;
