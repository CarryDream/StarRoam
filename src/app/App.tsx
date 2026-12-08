import { lazy, Suspense, useCallback, useState } from 'react';
import { ErrorBoundary } from '@/app/components/ErrorBoundary';
import { getUiText } from '@/app/i18n/translations';
import { GamePage, type GamePageProps } from '@/app/pages/GamePage';
import type { AssetShowcasePreset } from '@/game/core';
import { useAppStore } from '@/store/useAppStore';

const LazyAssetShowcasePage = lazy(() =>
  import('@/app/pages/AssetShowcasePage').then((mod) => ({
    default: mod.AssetShowcasePage,
  })),
);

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

function resolveInitialShowTitleScreen(props: GamePageProps): boolean {
  if (props.showTitleScreen !== undefined) {
    return props.showTitleScreen;
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('title') === '1') {
      return true;
    }
    if (params.get('play') === '1') {
      return false;
    }
  }
  if (props.sessionFactory !== undefined) {
    return false;
  }
  return typeof navigator !== 'undefined' && !navigator.webdriver;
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
  const locale = useAppStore((state) => state.locale);
  const t = getUiText(locale);
  const resolvedShowTitleScreen = resolveInitialShowTitleScreen(props);

  const handleSelectShowcase = useCallback((next: AssetShowcasePreset | null) => {
    setShowcasePreset(next);
    syncShowcaseQuery(next);
  }, []);

  return (
    <ErrorBoundary>
      {showcasePreset ? (
        <Suspense
          fallback={
            <main className="sr-viewport">
              <div className="sr-hud-layer">
                <section className="sr-center-card sr-compact-card">
                  <h1 className="sr-card-title">{t.loading.showcaseFallback}</h1>
                </section>
              </div>
            </main>
          }
        >
          <LazyAssetShowcasePage
            preset={showcasePreset}
            onChangePreset={(next) => handleSelectShowcase(next)}
            onExit={() => handleSelectShowcase(null)}
          />
        </Suspense>
      ) : (
        <GamePage
          {...props}
          showTitleScreen={resolvedShowTitleScreen}
          onOpenShowcase={() => handleSelectShowcase('board')}
        />
      )}
    </ErrorBoundary>
  );
}

export default App;
