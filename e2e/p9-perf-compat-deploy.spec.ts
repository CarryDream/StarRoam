import { expect, test, type Page } from '@playwright/test';

interface P9PerformanceTelemetry {
  sampleCount: number;
  frameTimeAvgMs: number;
  frameTimeP50Ms: number;
  frameTimeP95Ms: number;
  frameTimeMaxMs: number;
  estimatedFps: number;
  lastLoadDurationMs: number;
  initialLoadDurationMs: number | null;
  levelSwitchCount: number;
  jsHeapUsedMb: number | null;
}

interface P9LifecycleCounters {
  activeEngines: number;
  activeRenderLoops: number;
  activeSceneListeners: number;
}

interface P9DiagnosticsPayload {
  mounted: boolean;
  lifecycle: P9LifecycleCounters;
  session: {
    phase: string;
    stepCount: number;
    elapsedMs: number;
    qualityPreset: 'low' | 'medium' | 'high';
    ball: {
      position: [number, number, number];
      grounded: boolean;
    };
    levelProgress: {
      levelId: string;
      levelName: string;
    } | null;
    levelEntities: {
      meshes: number;
      bodies: number;
    };
    assets: {
      loadedIds: string[];
      fallbackIds: string[];
      missingCount: number;
    };
    lifecycle: P9LifecycleCounters;
    performance?: P9PerformanceTelemetry;
  } | null;
}

interface StorageLike {
  setItem(key: string, value: string): void;
}

const ALL_LEVEL_IDS = ['orbit-01', 'orbit-02', 'orbit-03', 'orbit-04', 'orbit-05'] as const;

function buildAllLevelsUnlockedSaveV2(): Record<string, unknown> {
  const levelRecords: Record<string, unknown> = {};
  for (const levelId of ALL_LEVEL_IDS) {
    levelRecords[levelId] = {
      unlocked: true,
      completed: true,
      bestStars: 3,
      bestScore: 2000,
      bestTimeMs: 45_000,
    };
  }

  return {
    schemaVersion: 2,
    updatedAt: Date.now(),
    levelRecords,
    settings: {
      audio: {
        masterVolume: 0.75,
        musicVolume: 0.45,
        sfxVolume: 0.85,
        voiceVolume: 0.8,
        muted: false,
        voiceEnabled: true,
      },
      qualityPreset: 'medium',
      reducedMotion: false,
      screenShakeEnabled: true,
      hapticsEnabled: true,
      locale: 'zh-CN',
      respawnMode: 'auto',
    },
    selectedSkinId: 'classic-blue',
    unlockedSkinIds: ['classic-blue', 'nebula-violet'],
    achievements: {},
    stats: {
      totalCoinsCollected: 60,
      totalClears: 5,
      highestCombo: 8,
      portalsUsed: 2,
      zeroDeathClears: 5,
    },
  };
}

async function readDiagnostics(page: Page): Promise<P9DiagnosticsPayload> {
  return page.evaluate(() => {
    const fn = (
      globalThis as unknown as { __STARROAM_READONLY_DIAGNOSTICS__?: () => P9DiagnosticsPayload }
    ).__STARROAM_READONLY_DIAGNOSTICS__;
    if (!fn) {
      throw new Error('Diagnostics hook unavailable');
    }
    return fn();
  });
}

async function waitForLevelReady(page: Page, expectedLevelId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const diag = await readDiagnostics(page);
        return (
          diag.session?.phase === 'playing' &&
          diag.session.levelProgress?.levelId === expectedLevelId &&
          diag.session.ball.grounded
        );
      },
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function waitForFrameSamples(page: Page, minSamples: number): Promise<P9DiagnosticsPayload> {
  await expect
    .poll(
      async () => (await readDiagnostics(page)).session?.performance?.sampleCount ?? 0,
      { timeout: 15_000 },
    )
    .toBeGreaterThanOrEqual(minSamples);
  return readDiagnostics(page);
}

async function waitForAdditionalSteps(page: Page, minDeltaSteps: number): Promise<void> {
  const startSteps = (await readDiagnostics(page)).session?.stepCount ?? 0;
  await expect
    .poll(
      async () => ((await readDiagnostics(page)).session?.stepCount ?? 0) - startSteps,
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(minDeltaSteps);
}

async function switchLevelViaModal(page: Page, targetLevelId: string): Promise<void> {
  await page.getByTestId('open-level-select-btn').click();
  await expect(page.getByTestId('level-select-modal')).toBeVisible();
  const levelBtn = page.getByTestId(`select-level-${targetLevelId}`);
  await expect(levelBtn).toBeEnabled();
  await levelBtn.click();
  await expect(page.getByTestId('level-select-modal')).toBeHidden();
  await waitForLevelReady(page, targetLevelId);
}

test.describe('P9 Compatibility Fallback, Performance Benchmark & 5-Level Stability', () => {
  test('renders friendly compatibility fallback when WebGL2 is unavailable without mounting canvas or throwing page errors', async ({
    page,
  }) => {
    test.setTimeout(30_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const g = globalThis as unknown as {
        HTMLCanvasElement?: {
          prototype?: {
            getContext?: (this: unknown, contextId: string, ...args: unknown[]) => unknown;
          };
        };
      };
      const proto = g.HTMLCanvasElement?.prototype;
      if (!proto || typeof proto.getContext !== 'function') {
        return;
      }
      const originalGetContext = proto.getContext;
      proto.getContext = function patchedGetContext(
        this: unknown,
        contextId: string,
        ...args: unknown[]
      ): unknown {
        if (
          contextId === 'webgl2' ||
          contextId === 'webgl' ||
          contextId === 'experimental-webgl'
        ) {
          return null;
        }
        return originalGetContext.call(this, contextId, ...args);
      };
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');

    await expect(page.getByTestId('compat-fallback-panel')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('compat-webgl2-status')).toContainText('不支持');
    await expect(page.getByTestId('compat-wasm-status')).toContainText('支持');
    await expect(page.getByTestId('compat-recheck-btn')).toBeVisible();
    await expect(page.getByTestId('game-canvas')).toHaveCount(0);

    // 点击“重新检测环境”应安全重检且仍保持友好降级、不抛异常
    await page.getByTestId('compat-recheck-btn').click();
    await expect(page.getByTestId('compat-fallback-panel')).toBeVisible();
    await expect(page.getByTestId('game-canvas')).toHaveCount(0);

    const diag = await readDiagnostics(page);
    expect(diag.mounted).toBe(false);
    expect(diag.session).toBeNull();
    expect(diag.lifecycle).toEqual({
      activeEngines: 0,
      activeRenderLoops: 0,
      activeSceneListeners: 0,
    });
    expect(pageErrors).toEqual([]);
  });

  test('benchmarks desktop (1280x720) quality presets + 5-level round-trip stability and mobile (390x844) performance', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    const desktopPageErrors: string[] = [];
    const desktopFailedRequests: string[] = [];
    page.on('pageerror', (err) => desktopPageErrors.push(err.message));
    page.on('requestfailed', (req) => desktopFailedRequests.push(`FAILED ${req.url()}`));
    page.on('response', (res) => {
      if (res.status() >= 400) {
        desktopFailedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    // 预写入合法 V2 存档以解锁全部 5 关，通过真实选关弹窗完成连续切关稳定性验证
    const unlockedSaveJson = JSON.stringify(buildAllLevelsUnlockedSaveV2());
    await page.addInitScript((serializedSave: string) => {
      const storage = (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
      storage?.setItem('starroam.save', serializedSave);
    }, unlockedSaveJson);

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await waitForLevelReady(page, 'orbit-01');

    // 1. 采集初始桌面帧时间样本与首屏加载耗时
    const initialDiag = await waitForFrameSamples(page, 20);
    const initialSession = initialDiag.session!;
    const initialPerf = initialSession.performance!;
    const initialOrbit01Entities = { ...initialSession.levelEntities };

    expect(initialPerf).toBeDefined();
    expect(initialPerf.sampleCount).toBeGreaterThanOrEqual(20);
    expect(initialPerf.frameTimeP50Ms).toBeGreaterThan(0);
    expect(initialPerf.frameTimeP95Ms).toBeGreaterThan(0);
    expect(initialPerf.estimatedFps).toBeGreaterThan(0);
    expect(initialPerf.initialLoadDurationMs).not.toBeNull();
    expect(initialPerf.initialLoadDurationMs!).toBeGreaterThan(0);
    expect(initialOrbit01Entities.meshes).toBeGreaterThan(0);
    expect(initialOrbit01Entities.bodies).toBeGreaterThan(0);
    expect(initialSession.assets.missingCount).toBe(0);
    expect(initialDiag.lifecycle).toEqual({
      activeEngines: 1,
      activeRenderLoops: 1,
      activeSceneListeners: 1,
    });

    // 2. 依次切换并验证 medium -> low -> high -> medium 三档画质预设
    const qualityPresetSamples: Array<{
      preset: string;
      sampleCount: number;
      frameTimeP50Ms: number;
      frameTimeP95Ms: number;
      estimatedFps: number;
      jsHeapUsedMb: number | null;
    }> = [];

    const recordQualitySample = async (expectedPreset: 'high' | 'medium' | 'low') => {
      await expect
        .poll(async () => (await readDiagnostics(page)).session?.qualityPreset, { timeout: 5_000 })
        .toBe(expectedPreset);
      await waitForAdditionalSteps(page, 12);
      const snap = await readDiagnostics(page);
      const perf = snap.session!.performance!;
      qualityPresetSamples.push({
        preset: snap.session!.qualityPreset,
        sampleCount: perf.sampleCount,
        frameTimeP50Ms: perf.frameTimeP50Ms,
        frameTimeP95Ms: perf.frameTimeP95Ms,
        estimatedFps: perf.estimatedFps,
        jsHeapUsedMb: perf.jsHeapUsedMb,
      });
    };

    await recordQualitySample('medium');
    await page.getByTestId('cycle-quality-btn').click();
    await recordQualitySample('low');
    await page.getByTestId('cycle-quality-btn').click();
    await recordQualitySample('high');
    await page.getByTestId('cycle-quality-btn').click();
    await expect
      .poll(async () => (await readDiagnostics(page)).session?.qualityPreset, { timeout: 5_000 })
      .toBe('medium');

    // 3. 经由真实 LevelSelectModal 连续切换 orbit-01 -> 02 -> 03 -> 04 -> 05 -> 01
    const levelSwitchTrend: Array<{
      stage: string;
      levelId: string;
      loadDurationMs: number;
      meshes: number;
      bodies: number;
      loadedAssetCount: number;
      jsHeapUsedMb: number | null;
      frameTimeP50Ms: number;
      frameTimeP95Ms: number;
      estimatedFps: number;
    }> = [
      {
        stage: 'initial',
        levelId: 'orbit-01',
        loadDurationMs: initialPerf.lastLoadDurationMs,
        meshes: initialOrbit01Entities.meshes,
        bodies: initialOrbit01Entities.bodies,
        loadedAssetCount: initialSession.assets.loadedIds.length,
        jsHeapUsedMb: initialPerf.jsHeapUsedMb,
        frameTimeP50Ms: initialPerf.frameTimeP50Ms,
        frameTimeP95Ms: initialPerf.frameTimeP95Ms,
        estimatedFps: initialPerf.estimatedFps,
      },
    ];

    const switchSequence = ['orbit-02', 'orbit-03', 'orbit-04', 'orbit-05', 'orbit-01'] as const;
    for (const [idx, targetLevelId] of switchSequence.entries()) {
      await switchLevelViaModal(page, targetLevelId);
      await waitForAdditionalSteps(page, 10);

      const diag = await readDiagnostics(page);
      const session = diag.session!;
      const perf = session.performance!;

      expect(session.assets.missingCount).toBe(0);
      expect(diag.lifecycle).toEqual({
        activeEngines: 1,
        activeRenderLoops: 1,
        activeSceneListeners: 1,
      });
      expect(session.lifecycle).toEqual({
        activeEngines: 1,
        activeRenderLoops: 1,
        activeSceneListeners: 1,
      });

      levelSwitchTrend.push({
        stage: `switch-${idx + 1}`,
        levelId: targetLevelId,
        loadDurationMs: perf.lastLoadDurationMs,
        meshes: session.levelEntities.meshes,
        bodies: session.levelEntities.bodies,
        loadedAssetCount: session.assets.loadedIds.length,
        jsHeapUsedMb: perf.jsHeapUsedMb,
        frameTimeP50Ms: perf.frameTimeP50Ms,
        frameTimeP95Ms: perf.frameTimeP95Ms,
        estimatedFps: perf.estimatedFps,
      });
    }

    // 4. 校验完整 5 关往返后回归 orbit-01 零实体/刚体泄漏与单例引擎生命周期
    const finalOrbit01Diag = await waitForFrameSamples(page, 20);
    const finalOrbit01Session = finalOrbit01Diag.session!;
    const finalOrbit01Perf = finalOrbit01Session.performance!;

    expect(finalOrbit01Session.levelProgress?.levelId).toBe('orbit-01');
    expect(finalOrbit01Session.levelEntities.meshes).toBe(initialOrbit01Entities.meshes);
    expect(finalOrbit01Session.levelEntities.bodies).toBe(initialOrbit01Entities.bodies);
    expect(finalOrbit01Diag.lifecycle).toEqual({
      activeEngines: 1,
      activeRenderLoops: 1,
      activeSceneListeners: 1,
    });
    expect(finalOrbit01Session.lifecycle).toEqual({
      activeEngines: 1,
      activeRenderLoops: 1,
      activeSceneListeners: 1,
    });
    expect(finalOrbit01Perf.levelSwitchCount).toBe(switchSequence.length);
    expect(finalOrbit01Perf.frameTimeP95Ms).toBeGreaterThan(0);
    expect(desktopFailedRequests).toEqual([]);
    expect(desktopPageErrors).toEqual([]);

    const desktopBenchmarkReport = {
      profile: 'desktop',
      viewport: '1280x720',
      initialLoadDurationMs: initialPerf.initialLoadDurationMs,
      qualityPresetSamples,
      orbit01EntityStability: {
        initial: initialOrbit01Entities,
        afterFiveStageRoundTrip: finalOrbit01Session.levelEntities,
        deltaMeshes: finalOrbit01Session.levelEntities.meshes - initialOrbit01Entities.meshes,
        deltaBodies: finalOrbit01Session.levelEntities.bodies - initialOrbit01Entities.bodies,
      },
      levelSwitchTrend,
      jsHeapTrendMb: levelSwitchTrend.map((item) => ({
        stage: item.stage,
        levelId: item.levelId,
        jsHeapUsedMb: item.jsHeapUsedMb,
      })),
      finalPerformance: finalOrbit01Perf,
      lifecycle: finalOrbit01Diag.lifecycle,
    };
    console.log('[P9 Benchmark Report]', JSON.stringify(desktopBenchmarkReport));

    // 5. 移动端视口 (390x844, hasTouch: true) 首关基准采集
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });

    try {
      const mobilePage = await mobileContext.newPage();
      const mobilePageErrors: string[] = [];
      const mobileFailedRequests: string[] = [];
      mobilePage.on('pageerror', (err) => mobilePageErrors.push(err.message));
      mobilePage.on('requestfailed', (req) => mobileFailedRequests.push(`FAILED ${req.url()}`));
      mobilePage.on('response', (res) => {
        if (res.status() >= 400) {
          mobileFailedRequests.push(`${res.status()} ${res.url()}`);
        }
      });

      await mobilePage.goto('/');
      await waitForLevelReady(mobilePage, 'orbit-01');
      await expect(mobilePage.getByTestId('touch-joystick')).toBeVisible();
      await expect(mobilePage.getByTestId('touch-jump-btn')).toBeVisible();

      const mobileDiag = await waitForFrameSamples(mobilePage, 20);
      const mobileSession = mobileDiag.session!;
      const mobilePerf = mobileSession.performance!;

      expect(mobilePerf).toBeDefined();
      expect(mobilePerf.sampleCount).toBeGreaterThanOrEqual(20);
      expect(mobilePerf.frameTimeP50Ms).toBeGreaterThan(0);
      expect(mobilePerf.frameTimeP95Ms).toBeGreaterThan(0);
      expect(mobilePerf.estimatedFps).toBeGreaterThan(0);
      expect(mobilePerf.initialLoadDurationMs).not.toBeNull();
      expect(mobilePerf.initialLoadDurationMs!).toBeGreaterThan(0);
      expect(mobileSession.assets.missingCount).toBe(0);
      expect(mobileDiag.lifecycle).toEqual({
        activeEngines: 1,
        activeRenderLoops: 1,
        activeSceneListeners: 1,
      });
      expect(mobileFailedRequests).toEqual([]);
      expect(mobilePageErrors).toEqual([]);

      const mobileBenchmarkReport = {
        profile: 'mobile',
        viewport: '390x844',
        hasTouch: true,
        qualityPreset: mobileSession.qualityPreset,
        initialLoadDurationMs: mobilePerf.initialLoadDurationMs,
        sampleCount: mobilePerf.sampleCount,
        frameTimeAvgMs: mobilePerf.frameTimeAvgMs,
        frameTimeP50Ms: mobilePerf.frameTimeP50Ms,
        frameTimeP95Ms: mobilePerf.frameTimeP95Ms,
        frameTimeMaxMs: mobilePerf.frameTimeMaxMs,
        estimatedFps: mobilePerf.estimatedFps,
        jsHeapUsedMb: mobilePerf.jsHeapUsedMb,
        levelEntities: mobileSession.levelEntities,
        lifecycle: mobileDiag.lifecycle,
      };
      console.log('[P9 Mobile Benchmark Report]', JSON.stringify(mobileBenchmarkReport));
    } finally {
      await mobileContext.close();
    }
  });
});
