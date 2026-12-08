import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILTIN_LEVEL_CATALOG, DEFAULT_LEVEL_ID, getNextLevelId } from '@/content/levels';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  STYLE_VERSION,
  type AudioSettings,
  type LevelSettlement,
  type QualityPreset,
  type SessionDiagnostics,
  type StarRoamSession,
  type WorldLifecycleCounters,
} from '@/game/contracts';
import { createGameSession, getWorldLifecycleCounters } from '@/game/core';
import { AchievementToast } from '@/app/components/AchievementToast';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { CanvasHost } from '@/app/components/CanvasHost';
import { CompatibilityFallback } from '@/app/components/CompatibilityFallback';
import { FailureOverlay } from '@/app/components/FailureOverlay';
import { GameHud } from '@/app/components/GameHud';
import { GrowthModal } from '@/app/components/GrowthModal';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { PauseOverlay } from '@/app/components/PauseOverlay';
import { RobotGuideToast } from '@/app/components/RobotGuideToast';
import { SaveNoticeBanner } from '@/app/components/SaveNoticeBanner';
import { SettlementOverlay } from '@/app/components/SettlementOverlay';
import { TouchControls } from '@/app/components/TouchControls';
import { detectRuntimeCapabilities } from '@/app/utils/runtimeCapabilities';
import { getTotalEarnedStars, getUnlockedLevelCount } from '@/store/levelProgression';
import { useAppStore } from '@/store/useAppStore';

export type SessionFactory = (canvas: HTMLCanvasElement) => StarRoamSession;

export interface GamePageProps {
  sessionFactory?: SessionFactory;
  defaultLevelId?: string;
  autoStart?: boolean;
  enforceCapabilitiesCheck?: boolean;
  onOpenShowcase?: () => void;
}

const QUALITY_ORDER: readonly QualityPreset[] = ['high', 'medium', 'low'];

interface ReadonlyDiagnosticsWindow extends Window {
  __STARROAM_READONLY_DIAGNOSTICS__?: () => {
    mounted: boolean;
    session: SessionDiagnostics | null;
    lifecycle: WorldLifecycleCounters;
  };
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPoints = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return coarsePointer || touchPoints || 'ontouchstart' in window;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function GamePage({
  sessionFactory = createGameSession,
  defaultLevelId = DEFAULT_LEVEL_ID,
  autoStart = true,
  enforceCapabilitiesCheck,
  onOpenShowcase,
}: GamePageProps) {
  const [capabilities, setLocalCapabilities] = useState(() => detectRuntimeCapabilities());
  const [canvasMounted, setCanvasMounted] = useState(true);
  const [touchVisible, setTouchVisible] = useState<boolean>(() => detectTouchDevice());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [controlsHintDismissed, setControlsHintDismissed] = useState(false);
  const [levelSelectOpen, setLevelSelectOpen] = useState(false);
  const [growthOpen, setGrowthOpen] = useState(false);
  const [revealedSettlement, setRevealedSettlement] = useState<LevelSettlement | null>(null);
  const pausedByModalRef = useRef(false);
  const sessionRef = useRef<StarRoamSession | null>(null);

  const phase = useAppStore((state) => state.phase);
  const currentLevelId = useAppStore((state) => state.levelId);
  const elapsedMs = useAppStore((state) => state.elapsedMs);
  const errorMessage = useAppStore((state) => state.errorMessage);
  const levelProgress = useAppStore((state) => state.levelProgress);
  const levelRecords = useAppStore((state) => state.levelRecords);
  const scoreHud = useAppStore((state) => state.scoreHud);
  const scoreGainSeq = useAppStore((state) => state.scoreGainSeq);
  const robotMessage = useAppStore((state) => state.robotMessage);
  const respawnMode = useAppStore((state) => state.respawnMode);
  const landingCount = useAppStore((state) => state.landingCount);
  const jumpCount = useAppStore((state) => state.jumpCount);
  const respawnCount = useAppStore((state) => state.respawnCount);
  const qualityPreset = useAppStore((state) => state.qualityPreset);
  const ballSkinId = useAppStore((state) => state.ballSkinId);
  const unlockedSkinIds = useAppStore((state) => state.unlockedSkinIds);
  const achievements = useAppStore((state) => state.achievements);
  const stats = useAppStore((state) => state.stats);
  const activeAchievementToast = useAppStore((state) => state.activeAchievementToast);
  const saveNotice = useAppStore((state) => state.saveNotice);
  const saveNoticeTone = useAppStore((state) => state.saveNoticeTone);
  const reducedMotion = useAppStore((state) => state.reducedMotion);
  const audioSettings = useAppStore((state) => state.audioSettings);
  const screenShakeEnabled = useAppStore((state) => state.screenShakeEnabled);
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const locale = useAppStore((state) => state.locale);
  const setCapabilities = useAppStore((state) => state.setCapabilities);
  const setQualityPreset = useAppStore((state) => state.setQualityPreset);
  const setBallSkinId = useAppStore((state) => state.setBallSkinId);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);
  const updateAudioSettings = useAppStore((state) => state.updateAudioSettings);
  const setScreenShakeEnabled = useAppStore((state) => state.setScreenShakeEnabled);
  const setHapticsEnabled = useAppStore((state) => state.setHapticsEnabled);
  const setLocale = useAppStore((state) => state.setLocale);
  const setRespawnModeStore = useAppStore((state) => state.setRespawnMode);
  const applySessionSnapshot = useAppStore((state) => state.applySessionSnapshot);
  const recordGrowthDelta = useAppStore((state) => state.recordGrowthDelta);
  const dismissAchievementToast = useAppStore((state) => state.dismissAchievementToast);
  const dismissSaveNotice = useAppStore((state) => state.dismissSaveNotice);
  const resetSaveData = useAppStore((state) => state.resetSaveData);
  const recordLanding = useAppStore((state) => state.recordLanding);
  const recordJump = useAppStore((state) => state.recordJump);
  const recordRespawn = useAppStore((state) => state.recordRespawn);
  const resetTelemetryMetrics = useAppStore((state) => state.resetTelemetryMetrics);

  useEffect(() => {
    setCapabilities(capabilities);
  }, [capabilities, setCapabilities]);

  const handleRecheckCapabilities = useCallback(() => {
    const nextCapabilities = detectRuntimeCapabilities();
    setLocalCapabilities(nextCapabilities);
    setCapabilities(nextCapabilities);
  }, [setCapabilities]);

  useEffect(() => {
    sessionRef.current?.setQualityPreset?.(qualityPreset);
  }, [qualityPreset]);

  useEffect(() => {
    sessionRef.current?.setBallSkin?.(ballSkinId);
  }, [ballSkinId]);

  useEffect(() => {
    sessionRef.current?.setReducedMotion?.(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    sessionRef.current?.setAudioSettings?.(audioSettings);
  }, [audioSettings]);

  useEffect(() => {
    sessionRef.current?.setFeedbackSettings?.({
      screenShakeEnabled,
      hapticsEnabled,
      locale,
    });
  }, [screenShakeEnabled, hapticsEnabled, locale]);

  // 球体跃入终点星门后先完整播放吸入跃迁与星爆庆祝动效，再弹出过关结算卡片
  const currentSettlement = scoreHud.settlement;
  useEffect(() => {
    if (!canvasMounted || phase !== 'completed' || !currentSettlement) {
      return;
    }
    const delayMs = reducedMotion ? 240 : 920;
    const timerId = window.setTimeout(() => {
      setRevealedSettlement(currentSettlement);
    }, delayMs);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [canvasMounted, phase, currentSettlement, reducedMotion]);
  const settlementVisible =
    canvasMounted &&
    phase === 'completed' &&
    currentSettlement !== null &&
    revealedSettlement === currentSettlement;

  useEffect(() => {
    const diagWindow = window as ReadonlyDiagnosticsWindow;
    diagWindow.__STARROAM_READONLY_DIAGNOSTICS__ = () => ({
      mounted: sessionRef.current !== null,
      session: sessionRef.current ? sessionRef.current.getDiagnostics() : null,
      lifecycle: getWorldLifecycleCounters(),
    });
    return () => {
      delete diagWindow.__STARROAM_READONLY_DIAGNOSTICS__;
    };
  }, []);

  // 成就解锁提示自动定时收起并轮播下一条
  useEffect(() => {
    if (!activeAchievementToast) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissAchievementToast();
    }, 4000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeAchievementToast, dismissAchievementToast]);

  const handleRestart = useCallback(
    (event?: React.MouseEvent<HTMLButtonElement>) => {
      event?.currentTarget.blur();
      const session = sessionRef.current;
      if (!session) {
        return;
      }
      session.playUiClick?.();
      resetTelemetryMetrics();
      void session.restart();
    },
    [resetTelemetryMetrics],
  );

  // 暂停快捷键 Esc / P（若选关或成长弹窗打开则优先关闭弹窗）与速通重开快捷键 R
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isEditableTarget(event.target)) {
        return;
      }
      if (event.code === 'Escape' && (levelSelectOpen || growthOpen)) {
        event.preventDefault();
        setLevelSelectOpen(false);
        setGrowthOpen(false);
        const session = sessionRef.current;
        if (pausedByModalRef.current && session && session.getPhase() === 'paused') {
          session.resume();
        }
        pausedByModalRef.current = false;
        return;
      }
      if (
        event.code === 'KeyR' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !levelSelectOpen &&
        !growthOpen &&
        !settingsOpen
      ) {
        const session = sessionRef.current;
        if (!session) {
          return;
        }
        const currentPhase = session.getPhase();
        if (
          currentPhase === 'playing' ||
          currentPhase === 'paused' ||
          currentPhase === 'completed'
        ) {
          event.preventDefault();
          handleRestart();
        }
        return;
      }
      if (event.code !== 'Escape' && event.code !== 'KeyP') {
        return;
      }
      const session = sessionRef.current;
      if (!session) {
        return;
      }
      const currentPhase = session.getPhase();
      if (currentPhase === 'playing') {
        event.preventDefault();
        session.pause();
      } else if (currentPhase === 'paused') {
        event.preventDefault();
        session.resume();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [growthOpen, handleRestart, levelSelectOpen, settingsOpen]);

  const controlsHintContextActive =
    canvasMounted &&
    phase === 'playing' &&
    !levelSelectOpen &&
    !growthOpen &&
    !settingsOpen;
  const showControlsHint = controlsHintContextActive && !controlsHintDismissed;

  // 首次进入游玩后约 4 秒或玩家开始移动/跳跃时自动淡出快捷键提示条
  useEffect(() => {
    if (!showControlsHint) {
      return;
    }
    const timerId = window.setTimeout(() => {
      setControlsHintDismissed(true);
    }, 4000);
    const handlePlayerActionKey = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }
      if (
        event.code === 'KeyW' ||
        event.code === 'KeyA' ||
        event.code === 'KeyS' ||
        event.code === 'KeyD' ||
        event.code === 'ArrowUp' ||
        event.code === 'ArrowDown' ||
        event.code === 'ArrowLeft' ||
        event.code === 'ArrowRight' ||
        event.code === 'Space'
      ) {
        setControlsHintDismissed(true);
      }
    };
    window.addEventListener('keydown', handlePlayerActionKey);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', handlePlayerActionKey);
    };
  }, [showControlsHint]);

  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      const session = sessionFactory(canvas);
      sessionRef.current = session;
      const storeState = useAppStore.getState();
      session.setRespawnMode(storeState.respawnMode);
      session.setQualityPreset?.(storeState.qualityPreset);
      session.setBallSkin?.(storeState.ballSkinId);
      session.setReducedMotion?.(storeState.reducedMotion);
      session.setAudioSettings?.(storeState.audioSettings);
      session.setFeedbackSettings?.({
        screenShakeEnabled: storeState.screenShakeEnabled,
        hapticsEnabled: storeState.hapticsEnabled,
        locale: storeState.locale,
      });
      resetTelemetryMetrics();

      const unsubscribeSnapshot = session.subscribeSnapshot((snapshot) => {
        applySessionSnapshot(snapshot);
      });
      const unsubscribeLanding = session.events.on('player:land', ({ impact }) => {
        recordLanding(impact);
      });
      const unsubscribeJump = session.events.on('player:jump', () => {
        recordJump();
        setControlsHintDismissed(true);
      });
      const unsubscribeRespawn = session.events.on('player:respawned', ({ respawnCount: count }) => {
        recordRespawn(count);
      });
      const unsubscribeCoin = session.events.on('coin:collected', () => {
        recordGrowthDelta({ coinsGainedDelta: 1 });
      });
      const unsubscribeCombo = session.events.on('combo:changed', ({ count }) => {
        if (count > 0) {
          recordGrowthDelta({ comboCount: count });
        }
      });
      const unsubscribeTeleport = session.events.on('player:teleported', () => {
        recordGrowthDelta({ portalUsedDelta: 1 });
      });

      let cancelled = false;
      void session.load(defaultLevelId).then(() => {
        if (!cancelled && autoStart && session.getPhase() === 'ready') {
          session.start();
        }
      });

      return () => {
        cancelled = true;
        unsubscribeTeleport();
        unsubscribeCombo();
        unsubscribeCoin();
        unsubscribeRespawn();
        unsubscribeJump();
        unsubscribeLanding();
        session.dispose();
        unsubscribeSnapshot();
        if (sessionRef.current === session) {
          sessionRef.current = null;
        }
      };
    },
    [
      applySessionSnapshot,
      autoStart,
      defaultLevelId,
      recordGrowthDelta,
      recordJump,
      recordLanding,
      recordRespawn,
      resetTelemetryMetrics,
      sessionFactory,
    ],
  );

  const handleTouchMove = useCallback((x: number, z: number) => {
    sessionRef.current?.setTouchMove(x, z);
  }, []);

  const handleTouchJump = useCallback((pressed: boolean) => {
    sessionRef.current?.setTouchJump(pressed);
  }, []);

  const readJoystickMotion = useCallback(() => {
    const session = sessionRef.current;
    if (!session) {
      return null;
    }
    const diag = session.getDiagnostics();
    return {
      inputX: diag.input.x,
      inputZ: diag.input.z,
      velX: diag.ball.linearVelocity[0],
      velZ: diag.ball.linearVelocity[2],
      velY: diag.ball.linearVelocity[1],
      jumpPressed: diag.input.jumpPressed,
      grounded: diag.ball.grounded,
    };
  }, []);

  const handleTogglePause = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.currentTarget.blur();
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    session.playUiClick?.();
    if (phase === 'playing') {
      session.pause();
    } else if (phase === 'paused') {
      session.resume();
    } else if (phase === 'ready') {
      session.start();
    }
  };

  const handleContinueFromFailure = () => {
    sessionRef.current?.playUiClick?.();
    sessionRef.current?.continueFromCheckpoint();
  };

  const handleRetryInit = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.currentTarget.blur();
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    resetTelemetryMetrics();
    void session.retry().then(() => {
      if (autoStart && session.getPhase() === 'ready') {
        session.start();
      }
    });
  };

  const handleToggleEngineMount = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.currentTarget.blur();
    const nextMounted = !canvasMounted;
    setCanvasMounted(nextMounted);
    if (!nextMounted) {
      resetTelemetryMetrics();
    }
  };

  const handleToggleRespawnMode = () => {
    sessionRef.current?.playUiClick?.();
    const nextMode = respawnMode === 'auto' ? 'prompt' : 'auto';
    setRespawnModeStore(nextMode);
    sessionRef.current?.setRespawnMode(nextMode);
  };

  const handleCycleQuality = () => {
    sessionRef.current?.playUiClick?.();
    const idx = QUALITY_ORDER.indexOf(qualityPreset);
    const nextQuality = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length] ?? 'high';
    setQualityPreset(nextQuality);
  };

  const handleCycleBallSkin = () => {
    sessionRef.current?.playUiClick?.();
    const available = BALL_SKIN_PRESETS.filter((item) => unlockedSkinIds.includes(item.id));
    const pool = available.length > 0 ? available : BALL_SKIN_PRESETS;
    const idx = pool.findIndex((item) => item.id === ballSkinId);
    const nextSkin = pool[(idx + 1) % pool.length] ?? pool[0]!;
    setBallSkinId(nextSkin.id);
  };

  const handleUpdateAudio = (partial: Partial<AudioSettings>) => {
    sessionRef.current?.unlockAudio?.();
    updateAudioSettings(partial);
  };

  const handleToggleMute = () => {
    sessionRef.current?.unlockAudio?.();
    const nextMuted = !audioSettings.muted;
    updateAudioSettings({ muted: nextMuted });
    if (!nextMuted) {
      sessionRef.current?.playUiClick?.();
    }
  };

  const handleOpenLevelSelect = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setSettingsOpen(false);
    setGrowthOpen(false);
    if (session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!growthOpen) {
      pausedByModalRef.current = false;
    }
    setLevelSelectOpen(true);
  };

  const handleCloseLevelSelect = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setLevelSelectOpen(false);
    if (pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleOpenGrowth = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    if (session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!levelSelectOpen) {
      pausedByModalRef.current = false;
    }
    setGrowthOpen(true);
  };

  const handleCloseGrowth = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setGrowthOpen(false);
    if (pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleResetSave = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    resetSaveData();
    pausedByModalRef.current = false;
    setGrowthOpen(false);
    setLevelSelectOpen(false);
    setSettingsOpen(false);
    resetTelemetryMetrics();
    if (session) {
      void session.load(defaultLevelId).then(() => {
        if (autoStart && session.getPhase() === 'ready') {
          session.start();
        }
      });
    }
  };

  const handleSelectLevel = (targetLevelId: string) => {
    const session = sessionRef.current;
    const record = useAppStore.getState().levelRecords[targetLevelId];
    if (!session || !record?.unlocked) {
      return;
    }
    session.playUiClick?.();
    pausedByModalRef.current = false;
    setLevelSelectOpen(false);
    setGrowthOpen(false);
    setSettingsOpen(false);
    resetTelemetryMetrics();
    void session.load(targetLevelId).then(() => {
      if (autoStart && session.getPhase() === 'ready') {
        session.start();
      }
    });
  };

  const activeLevelId = currentLevelId ?? levelProgress?.levelId ?? defaultLevelId;
  const nextLevelId = getNextLevelId(activeLevelId);
  const nextLevelMeta = nextLevelId
    ? (BUILTIN_LEVEL_CATALOG.find((item) => item.id === nextLevelId) ?? null)
    : null;
  const unlockedLevelCount = getUnlockedLevelCount(levelRecords, BUILTIN_LEVEL_CATALOG);
  const totalEarnedStars = getTotalEarnedStars(levelRecords, BUILTIN_LEVEL_CATALOG);
  const unlockedAchievementCount = Object.keys(achievements).length;

  const handleNextLevel = () => {
    if (!nextLevelMeta) {
      return;
    }
    handleSelectLevel(nextLevelMeta.id);
  };

  const hapticsSupported =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  const isInitFailure = canvasMounted && phase === 'failed' && errorMessage !== null;
  const isGameplayFailure =
    canvasMounted && phase === 'failed' && errorMessage === null && scoreHud.failureSummary !== null;
  const touchDisabled = !canvasMounted || phase !== 'playing';

  const shouldGateCapabilities =
    enforceCapabilitiesCheck ?? sessionFactory === createGameSession;
  const capabilitiesUnsupported =
    shouldGateCapabilities && (!capabilities.webgl2 || !capabilities.wasm);

  if (capabilitiesUnsupported) {
    return (
      <main
        className="sr-viewport sr-compat-viewport"
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        data-phase="failed"
      >
        <CompatibilityFallback
          capabilities={capabilities}
          onRecheck={handleRecheckCapabilities}
        />
      </main>
    );
  }

  return (
    <main
      className="sr-viewport"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-phase={canvasMounted ? phase : 'disposed'}
    >
      {canvasMounted ? (
        <CanvasHost onCanvasReady={handleCanvasReady} />
      ) : (
        <div className="sr-canvas-unmounted" data-testid="canvas-unmounted" />
      )}

      <div className="sr-hud-layer">
        <GameHud
          canvasMounted={canvasMounted}
          phase={phase}
          elapsedMs={elapsedMs}
          levelProgress={levelProgress}
          scoreHud={scoreHud}
          scoreGainSeq={scoreGainSeq}
          qualityPreset={qualityPreset}
          ballSkinId={ballSkinId}
          reducedMotion={reducedMotion}
          muted={audioSettings.muted}
          settingsOpen={settingsOpen}
          unlockedLevelCount={unlockedLevelCount}
          totalLevelCount={BUILTIN_LEVEL_CATALOG.length}
          unlockedAchievementCount={unlockedAchievementCount}
          totalAchievementCount={ACHIEVEMENT_DEFINITIONS.length}
          onOpenLevelSelect={handleOpenLevelSelect}
          onOpenGrowth={handleOpenGrowth}
          onCycleQuality={handleCycleQuality}
          onCycleBallSkin={handleCycleBallSkin}
          onToggleMute={handleToggleMute}
          onToggleSettings={() => {
            sessionRef.current?.playUiClick?.();
            setSettingsOpen((prev) => !prev);
          }}
        />

        <SaveNoticeBanner
          notice={saveNotice}
          tone={saveNoticeTone}
          onDismiss={dismissSaveNotice}
        />

        <AchievementToast
          achievement={activeAchievementToast}
          reducedMotion={reducedMotion}
          onDismiss={dismissAchievementToast}
        />

        {canvasMounted && (
          <RobotGuideToast message={robotMessage} reducedMotion={reducedMotion} />
        )}

        <AudioSettingsPanel
          open={settingsOpen}
          audioSettings={audioSettings}
          qualityPreset={qualityPreset}
          ballSkinId={ballSkinId}
          unlockedSkinIds={unlockedSkinIds}
          screenShakeEnabled={screenShakeEnabled}
          hapticsEnabled={hapticsEnabled}
          hapticsSupported={hapticsSupported}
          locale={locale}
          telemetry={{ landingCount, jumpCount, respawnCount }}
          onUpdateAudio={handleUpdateAudio}
          onSelectQuality={(preset) => setQualityPreset(preset)}
          onSelectBallSkin={(skinId) => setBallSkinId(skinId)}
          onToggleScreenShake={() => setScreenShakeEnabled(!screenShakeEnabled)}
          onToggleHaptics={() => setHapticsEnabled(!hapticsEnabled)}
          onToggleLocale={() => setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
          onClose={() => setSettingsOpen(false)}
          onInteraction={() => sessionRef.current?.playUiClick?.()}
        />

        {canvasMounted && phase === 'loading' && (
          <section className="sr-center-card sr-compact-card" aria-live="polite">
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>INITIALIZING BABYLON + HAVOK</span>
            </div>
            <h1 className="sr-card-title">正在装载物理与轨道场景</h1>
            <p className="sr-card-desc">
              正在初始化 WebGL 引擎与 Havok Physics V2 WASM 模块，完成后可使用 WASD/方向键与空格或触屏操控能量球。
            </p>
          </section>
        )}

        {canvasMounted && phase === 'paused' && !levelSelectOpen && !growthOpen && (
          <PauseOverlay
            elapsedMs={elapsedMs}
            levelProgress={levelProgress}
            scoreHud={scoreHud}
            reducedMotion={reducedMotion}
            onResume={() => handleTogglePause()}
            onRestart={() => handleRestart()}
            onOpenLevelSelect={handleOpenLevelSelect}
            onExit={() => handleToggleEngineMount()}
          />
        )}

        {isInitFailure && (
          <section
            className="sr-error-card sr-center-overlay-error"
            role="alert"
            aria-live="assertive"
            data-testid="engine-error-panel"
          >
            <div className="sr-error-badge">
              <svg
                className="sr-icon-danger"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>物理 / 渲染初始化失败 · 未降级</span>
            </div>
            <h1 className="sr-error-title">无法启动 3D 物理引擎</h1>
            <p className="sr-error-message">
              StarRoam 需要 WebGL2 与 Havok WASM 物理运行时才能正常游玩，系统不会静默降级为无物理模式。
            </p>
            <pre className="sr-error-detail" data-testid="engine-error-message">
              {errorMessage}
            </pre>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleRetryInit}
              >
                重试初始化
              </button>
              <button
                type="button"
                className="sr-btn sr-btn-secondary"
                onClick={handleToggleEngineMount}
              >
                退出画布
              </button>
            </div>
          </section>
        )}

        {isGameplayFailure && scoreHud.failureSummary && (
          <FailureOverlay
            summary={scoreHud.failureSummary}
            reducedMotion={reducedMotion}
            onContinue={handleContinueFromFailure}
            onRestart={() => handleRestart()}
          />
        )}

        {canvasMounted &&
          phase === 'completed' &&
          scoreHud.settlement &&
          settlementVisible &&
          !levelSelectOpen &&
          !growthOpen && (
            <SettlementOverlay
            settlement={scoreHud.settlement}
            reducedMotion={reducedMotion}
            nextLevel={nextLevelMeta ? { id: nextLevelMeta.id, name: nextLevelMeta.name } : null}
            isFinalCampaignLevel={nextLevelMeta === null}
            onNextLevel={handleNextLevel}
            onOpenLevelSelect={handleOpenLevelSelect}
            onRestart={() => handleRestart()}
          />
        )}

        <LevelSelectModal
          open={levelSelectOpen}
          catalog={BUILTIN_LEVEL_CATALOG}
          records={levelRecords}
          currentLevelId={activeLevelId}
          reducedMotion={reducedMotion}
          onSelectLevel={handleSelectLevel}
          onClose={handleCloseLevelSelect}
        />

        <GrowthModal
          open={growthOpen}
          achievements={achievements}
          unlockedSkinIds={unlockedSkinIds}
          selectedSkinId={ballSkinId}
          stats={stats}
          totalStars={totalEarnedStars}
          reducedMotion={reducedMotion}
          onSelectSkin={(skinId) => {
            sessionRef.current?.playUiClick?.();
            setBallSkinId(skinId);
          }}
          onResetSave={handleResetSave}
          onClose={handleCloseGrowth}
        />

        {!canvasMounted && (
          <section className="sr-center-card sr-compact-card" data-testid="engine-exited-panel">
            <div className="sr-card-eyebrow">
              <span className="sr-status-dot sr-status-dot-neutral" aria-hidden="true" />
              <span>SESSION DISPOSED</span>
            </div>
            <h1 className="sr-card-title">引擎会话已完整销毁</h1>
            <p className="sr-card-desc">
              Canvas 宿主、渲染循环、物理刚体与输入监听器已全部释放。点击下方按钮重新进入 3D 轨道场景。
            </p>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleToggleEngineMount}
              >
                进入轨道场景
              </button>
            </div>
          </section>
        )}

        <TouchControls
          visible={touchVisible && canvasMounted && phase !== 'failed' && phase !== 'completed'}
          disabled={touchDisabled}
          reducedMotion={reducedMotion}
          readMotion={readJoystickMotion}
          onMove={handleTouchMove}
          onJumpChange={handleTouchJump}
        />

        {controlsHintContextActive && (
          <div
            className={`sr-controls-hint-pill ${showControlsHint ? 'sr-controls-hint-visible' : 'sr-controls-hint-hidden'}`}
            data-testid="controls-hint-pill"
            data-visible={showControlsHint ? 'true' : 'false'}
            aria-hidden={!showControlsHint}
          >
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">WASD</kbd> / 方向键移动
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">空格</kbd>跳跃
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">R</kbd> 重开
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">Esc</kbd> 暂停
            </span>
          </div>
        )}

        <footer className="sr-bottombar" aria-label="游戏控制栏">
          <div className="sr-control-bar sr-arcade-dock">
            <button
              type="button"
              className="sr-btn sr-btn-primary sr-btn-sm sr-dock-btn"
              disabled={!canvasMounted || (phase !== 'playing' && phase !== 'paused' && phase !== 'ready')}
              onClick={handleTogglePause}
            >
              {phase === 'playing' ? '暂停' : phase === 'paused' ? '继续' : '开始'}
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm sr-dock-btn"
              data-testid="restart-level-btn"
              aria-label="重新开始（重新下落）"
              title="重新开始本关（快捷键 R）"
              disabled={!canvasMounted || phase === 'loading' || phase === 'disposed'}
              onClick={handleRestart}
            >
              重新开始
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm sr-dock-btn"
              data-testid="toggle-engine-mount-btn"
              onClick={handleToggleEngineMount}
            >
              {canvasMounted ? '退出引擎' : '进入引擎'}
            </button>
            <span className="sr-control-divider" aria-hidden="true" />
            <button
              type="button"
              className="sr-dock-chip"
              data-testid="toggle-respawn-mode-btn"
              title="切换跌落处理模式：无缝重生或弹出失败结算"
              aria-pressed={respawnMode === 'prompt'}
              onClick={(event) => {
                event.currentTarget.blur();
                handleToggleRespawnMode();
              }}
            >
              {respawnMode === 'prompt' ? '失败：结算弹窗' : '失败：无缝重生'}
            </button>
            <button
              type="button"
              className="sr-dock-chip"
              data-testid="toggle-touch-btn"
              aria-pressed={touchVisible}
              onClick={(event) => {
                event.currentTarget.blur();
                sessionRef.current?.playUiClick?.();
                setTouchVisible((prev) => !prev);
              }}
            >
              {touchVisible ? '触控：开' : '触控：关'}
            </button>
            <button
              type="button"
              className="sr-dock-chip"
              data-testid="toggle-reduced-motion-btn"
              aria-pressed={reducedMotion}
              onClick={(event) => {
                event.currentTarget.blur();
                sessionRef.current?.playUiClick?.();
                setReducedMotion(!reducedMotion);
              }}
            >
              {reducedMotion ? '动态效果：已减弱' : '动态效果：标准'}
            </button>
            {onOpenShowcase && (
              <button
                type="button"
                className="sr-dock-chip"
                data-testid="open-showcase-btn"
                title="打开固定相机核心资产验收展台"
                onClick={(event) => {
                  event.currentTarget.blur();
                  sessionRef.current?.playUiClick?.();
                  onOpenShowcase();
                }}
              >
                资产展台
              </button>
            )}
            <button
              type="button"
              className={`sr-dock-chip sr-dock-telemetry-toggle ${telemetryOpen ? 'sr-dock-chip-active' : ''}`}
              data-testid="toggle-telemetry-btn"
              aria-expanded={telemetryOpen}
              title={telemetryOpen ? '收起运行遥测数据' : '展开运行遥测数据'}
              onClick={(event) => {
                event.currentTarget.blur();
                sessionRef.current?.playUiClick?.();
                setTelemetryOpen((prev) => !prev);
              }}
            >
              遥测
            </button>
            <span
              className={`sr-dock-telemetry ${telemetryOpen ? 'sr-dock-telemetry-expanded' : 'sr-dock-telemetry-collapsed'}`}
              data-testid="dock-telemetry-readout"
              data-expanded={telemetryOpen ? 'true' : 'false'}
              aria-label="物理遥测"
            >
              <span data-testid="landing-counter">着陆 {landingCount}</span>
              <span data-testid="jump-counter">跳跃 {jumpCount}</span>
              <span data-testid="respawn-counter">重生 {respawnCount}</span>
              <span>Style v{STYLE_VERSION}</span>
            </span>
          </div>
        </footer>
      </div>
    </main>
  );
}
