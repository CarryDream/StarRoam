import { useCallback, useEffect, useRef, useState } from 'react';
import { BUILTIN_LEVEL_CATALOG, DEFAULT_LEVEL_ID, getNextLevelId } from '@/content/levels';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  CAMERA_PRESET_IDS,
  STYLE_VERSION,
  type AudioSettings,
  type EndlessThemeChoice,
  type LevelConfig,
  type LevelSettlement,
  type QualityPreset,
  type SessionDiagnostics,
  type StarRoamSession,
  type WorldLifecycleCounters,
} from '@/game/contracts';
import {
  createGameSession,
  generateEndlessLevel,
  getDailyEndlessDateKey,
  getWorldLifecycleCounters,
} from '@/game/core';
import { AchievementToast } from '@/app/components/AchievementToast';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { CanvasHost } from '@/app/components/CanvasHost';
import { CompatibilityFallback } from '@/app/components/CompatibilityFallback';
import { EndlessModal } from '@/app/components/EndlessModal';
import { FailureOverlay } from '@/app/components/FailureOverlay';
import { GameHud } from '@/app/components/GameHud';
import { GrowthModal } from '@/app/components/GrowthModal';
import { LevelSelectModal } from '@/app/components/LevelSelectModal';
import { LevelWorkshopModal } from '@/app/components/LevelWorkshopModal';
import { PauseOverlay } from '@/app/components/PauseOverlay';
import { RobotGuideToast } from '@/app/components/RobotGuideToast';
import { SaveNoticeBanner } from '@/app/components/SaveNoticeBanner';
import { SettlementOverlay } from '@/app/components/SettlementOverlay';
import { SpeedOverlay } from '@/app/components/SpeedOverlay';
import { SplitDeltaToast } from '@/app/components/SplitDeltaToast';
import { TitleOverlay } from '@/app/components/TitleOverlay';
import { TouchControls } from '@/app/components/TouchControls';
import { getUiText } from '@/app/i18n/translations';
import { detectRuntimeCapabilities } from '@/app/utils/runtimeCapabilities';
import { getTotalEarnedStars, getUnlockedLevelCount } from '@/store/levelProgression';
import { useAppStore } from '@/store/useAppStore';

export type SessionFactory = (canvas: HTMLCanvasElement) => StarRoamSession;

export interface GamePageProps {
  sessionFactory?: SessionFactory;
  defaultLevelId?: string;
  autoStart?: boolean;
  showTitleScreen?: boolean;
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
  showTitleScreen = false,
  enforceCapabilitiesCheck,
  onOpenShowcase,
}: GamePageProps) {
  const [capabilities, setLocalCapabilities] = useState(() => detectRuntimeCapabilities());
  const [canvasMounted, setCanvasMounted] = useState(true);
  const [touchVisible, setTouchVisible] = useState<boolean>(() => detectTouchDevice());
  const [titleOpen, setTitleOpen] = useState<boolean>(() => showTitleScreen);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [controlsHintDismissed, setControlsHintDismissed] = useState(false);
  const [levelSelectOpen, setLevelSelectOpen] = useState(false);
  const [growthOpen, setGrowthOpen] = useState(false);
  const [endlessOpen, setEndlessOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [workshopDraft, setWorkshopDraft] = useState<LevelConfig | null>(null);
  const [activeEndlessMode, setActiveEndlessMode] = useState<'daily' | 'free' | null>(null);
  const [endlessDistanceM, setEndlessDistanceM] = useState<number | null>(null);
  const [playtestingWorkshop, setPlaytestingWorkshop] = useState(false);
  const [revealedSettlement, setRevealedSettlement] = useState<LevelSettlement | null>(null);
  const pausedByModalRef = useRef(false);
  const titleOpenRef = useRef(titleOpen);
  const sessionRef = useRef<StarRoamSession | null>(null);
  const activeEndlessRef = useRef<{
    levelId: string;
    mode: 'daily' | 'free';
    dailyDateKey?: string;
    peakDistanceM: number;
    lastScore: number;
    recorded: boolean;
  } | null>(null);
  const endlessDistanceRef = useRef<number | null>(null);

  useEffect(() => {
    titleOpenRef.current = titleOpen;
  }, [titleOpen]);

  const phase = useAppStore((state) => state.phase);
  const currentLevelId = useAppStore((state) => state.levelId);
  const elapsedMs = useAppStore((state) => state.elapsedMs);
  const errorMessage = useAppStore((state) => state.errorMessage);
  const levelProgress = useAppStore((state) => state.levelProgress);
  const levelRecords = useAppStore((state) => state.levelRecords);
  const scoreHud = useAppStore((state) => state.scoreHud);
  const scoreGainSeq = useAppStore((state) => state.scoreGainSeq);
  const abilityHud = useAppStore((state) => state.abilityHud);
  const robotMessage = useAppStore((state) => state.robotMessage);
  const latestSplit = useAppStore((state) => state.latestSplit);
  const gamepadConnected = useAppStore((state) => state.gamepadConnected);
  const respawnMode = useAppStore((state) => state.respawnMode);
  const landingCount = useAppStore((state) => state.landingCount);
  const jumpCount = useAppStore((state) => state.jumpCount);
  const respawnCount = useAppStore((state) => state.respawnCount);
  const qualityPreset = useAppStore((state) => state.qualityPreset);
  const ballSkinId = useAppStore((state) => state.ballSkinId);
  const unlockedSkinIds = useAppStore((state) => state.unlockedSkinIds);
  const achievements = useAppStore((state) => state.achievements);
  const stats = useAppStore((state) => state.stats);
  const endlessRecord = useAppStore((state) => state.endlessRecord);
  const customLevels = useAppStore((state) => state.customLevels);
  const activeAchievementToast = useAppStore((state) => state.activeAchievementToast);
  const saveNotice = useAppStore((state) => state.saveNotice);
  const saveNoticeTone = useAppStore((state) => state.saveNoticeTone);
  const reducedMotion = useAppStore((state) => state.reducedMotion);
  const audioSettings = useAppStore((state) => state.audioSettings);
  const screenShakeEnabled = useAppStore((state) => state.screenShakeEnabled);
  const hapticsEnabled = useAppStore((state) => state.hapticsEnabled);
  const touchLayout = useAppStore((state) => state.touchLayout);
  const touchSensitivity = useAppStore((state) => state.touchSensitivity);
  const guardrailAssist = useAppStore((state) => state.guardrailAssist);
  const cameraPreset = useAppStore((state) => state.cameraPreset);
  const locale = useAppStore((state) => state.locale);
  const setCapabilities = useAppStore((state) => state.setCapabilities);
  const setQualityPreset = useAppStore((state) => state.setQualityPreset);
  const setBallSkinId = useAppStore((state) => state.setBallSkinId);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);
  const updateAudioSettings = useAppStore((state) => state.updateAudioSettings);
  const setScreenShakeEnabled = useAppStore((state) => state.setScreenShakeEnabled);
  const setHapticsEnabled = useAppStore((state) => state.setHapticsEnabled);
  const setTouchLayout = useAppStore((state) => state.setTouchLayout);
  const setTouchSensitivity = useAppStore((state) => state.setTouchSensitivity);
  const setGuardrailAssist = useAppStore((state) => state.setGuardrailAssist);
  const setCameraPreset = useAppStore((state) => state.setCameraPreset);
  const setLocale = useAppStore((state) => state.setLocale);
  const setRespawnModeStore = useAppStore((state) => state.setRespawnMode);
  const applySessionSnapshot = useAppStore((state) => state.applySessionSnapshot);
  const setLatestSplit = useAppStore((state) => state.setLatestSplit);
  const recordLevelGhost = useAppStore((state) => state.recordLevelGhost);
  const recordEndlessRun = useAppStore((state) => state.recordEndlessRun);
  const saveCustomLevel = useAppStore((state) => state.saveCustomLevel);
  const deleteCustomLevel = useAppStore((state) => state.deleteCustomLevel);
  const recordGrowthDelta = useAppStore((state) => state.recordGrowthDelta);
  const dismissAchievementToast = useAppStore((state) => state.dismissAchievementToast);
  const dismissSaveNotice = useAppStore((state) => state.dismissSaveNotice);
  const resetSaveData = useAppStore((state) => state.resetSaveData);
  const recordLanding = useAppStore((state) => state.recordLanding);
  const recordJump = useAppStore((state) => state.recordJump);
  const recordRespawn = useAppStore((state) => state.recordRespawn);
  const resetTelemetryMetrics = useAppStore((state) => state.resetTelemetryMetrics);

  const t = getUiText(locale);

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
    sessionRef.current?.setTouchSensitivity?.(touchSensitivity);
  }, [touchSensitivity]);

  useEffect(() => {
    sessionRef.current?.setGuardrailAssist?.(guardrailAssist);
  }, [guardrailAssist]);

  useEffect(() => {
    sessionRef.current?.setCameraPreset?.(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    sessionRef.current?.setTitleOrbitMode?.(titleOpen);
  }, [titleOpen]);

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

  const commitActiveEndlessRun = useCallback(
    (scoreOverride?: number) => {
      const run = activeEndlessRef.current;
      if (!run || run.recorded) {
        return;
      }
      const finalScore = scoreOverride ?? run.lastScore;
      if (run.peakDistanceM <= 0 && finalScore <= 0) {
        return;
      }
      run.recorded = true;
      recordEndlessRun({
        distanceM: run.peakDistanceM,
        score: finalScore,
        dailyDateKey: run.dailyDateKey,
      });
    },
    [recordEndlessRun],
  );

  const clearActiveEndlessRun = useCallback(() => {
    commitActiveEndlessRun();
    activeEndlessRef.current = null;
    endlessDistanceRef.current = null;
    setActiveEndlessMode(null);
    setEndlessDistanceM(null);
  }, [commitActiveEndlessRun]);

  const handleRestart = useCallback(
    (event?: React.MouseEvent<HTMLButtonElement>) => {
      event?.currentTarget.blur();
      const session = sessionRef.current;
      if (!session) {
        return;
      }
      if (activeEndlessRef.current) {
        commitActiveEndlessRun();
        activeEndlessRef.current = {
          ...activeEndlessRef.current,
          peakDistanceM: 0,
          lastScore: 0,
          recorded: false,
        };
        endlessDistanceRef.current = 0;
        setEndlessDistanceM(0);
      }
      session.playUiClick?.();
      resetTelemetryMetrics();
      setLatestSplit(null);
      const state = useAppStore.getState();
      const activeId = state.levelId ?? state.levelProgress?.levelId ?? defaultLevelId;
      session.setGhostPlayback?.(state.ghosts[activeId] ?? null);
      void session.restart().then(() => {
        const latest = useAppStore.getState();
        const id = latest.levelId ?? latest.levelProgress?.levelId ?? defaultLevelId;
        session.setGhostPlayback?.(latest.ghosts[id] ?? null);
        session.setGuardrailAssist?.(latest.guardrailAssist);
        session.setCameraPreset?.(latest.cameraPreset);
      });
    },
    [commitActiveEndlessRun, defaultLevelId, resetTelemetryMetrics, setLatestSplit],
  );

  const handleCycleCameraPreset = useCallback(
    (event?: React.MouseEvent<HTMLButtonElement>) => {
      event?.currentTarget.blur();
      sessionRef.current?.playUiClick?.();
      const currentPreset = useAppStore.getState().cameraPreset;
      const idx = CAMERA_PRESET_IDS.indexOf(currentPreset);
      const nextPreset = CAMERA_PRESET_IDS[(idx + 1) % CAMERA_PRESET_IDS.length] ?? 'standard';
      setCameraPreset(nextPreset);
    },
    [setCameraPreset],
  );

  // 暂停快捷键 Esc / P（若模态弹窗打开则优先关闭弹窗）、速通重开快捷键 R 与视角切换快捷键 C
  useEffect(() => {
    const anyModalOpen =
      levelSelectOpen || growthOpen || settingsOpen || endlessOpen || workshopOpen;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isEditableTarget(event.target)) {
        return;
      }
      if (event.code === 'Escape' && anyModalOpen) {
        event.preventDefault();
        setLevelSelectOpen(false);
        setGrowthOpen(false);
        setSettingsOpen(false);
        setEndlessOpen(false);
        setWorkshopOpen(false);
        const session = sessionRef.current;
        if (
          !titleOpenRef.current &&
          pausedByModalRef.current &&
          session &&
          session.getPhase() === 'paused'
        ) {
          session.resume();
        }
        pausedByModalRef.current = false;
        return;
      }
      if (titleOpen) {
        return;
      }
      if (
        event.code === 'KeyR' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !anyModalOpen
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
      if (
        event.code === 'KeyC' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !anyModalOpen
      ) {
        const session = sessionRef.current;
        if (!session) {
          return;
        }
        const currentPhase = session.getPhase();
        if (
          currentPhase === 'playing' ||
          currentPhase === 'paused' ||
          currentPhase === 'ready'
        ) {
          event.preventDefault();
          handleCycleCameraPreset();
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
  }, [
    endlessOpen,
    growthOpen,
    handleCycleCameraPreset,
    handleRestart,
    levelSelectOpen,
    settingsOpen,
    titleOpen,
    workshopOpen,
  ]);

  const controlsHintContextActive =
    canvasMounted &&
    !titleOpen &&
    phase === 'playing' &&
    !levelSelectOpen &&
    !growthOpen &&
    !settingsOpen &&
    !endlessOpen &&
    !workshopOpen;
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
      session.setTouchSensitivity?.(storeState.touchSensitivity);
      session.setGuardrailAssist?.(storeState.guardrailAssist);
      session.setCameraPreset?.(storeState.cameraPreset);
      session.setFeedbackSettings?.({
        screenShakeEnabled: storeState.screenShakeEnabled,
        hapticsEnabled: storeState.hapticsEnabled,
        locale: storeState.locale,
      });
      resetTelemetryMetrics();
      setLatestSplit(null);

      const unsubscribeSnapshot = session.subscribeSnapshot((snapshot) => {
        const completedGhost =
          snapshot.phase === 'completed' ? (session.getLastCompletedGhost?.() ?? null) : null;
        applySessionSnapshot(snapshot, completedGhost);

        const activeEndless = activeEndlessRef.current;
        if (activeEndless && snapshot.levelId === activeEndless.levelId) {
          activeEndless.lastScore = snapshot.scoreHud.score;
          const ballZ = session.getDiagnostics().ball.position[2];
          const meters = Number.isFinite(ballZ) ? Math.max(0, Math.floor(ballZ)) : 0;
          if (meters > activeEndless.peakDistanceM) {
            activeEndless.peakDistanceM = meters;
          }
          if (meters !== endlessDistanceRef.current) {
            endlessDistanceRef.current = meters;
            setEndlessDistanceM(meters);
          }
          if (snapshot.phase === 'completed' || snapshot.phase === 'failed') {
            commitActiveEndlessRun(snapshot.scoreHud.score);
          }
        }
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
      const unsubscribeSplit = session.events.on('checkpoint:split', (split) => {
        setLatestSplit(split);
      });
      const unsubscribeCompleted = session.events.on('level:completed', () => {
        const ghost = session.getLastCompletedGhost?.() ?? null;
        const completedLevelId = session.getSnapshot().levelId ?? defaultLevelId;
        if (ghost && completedLevelId) {
          recordLevelGhost(completedLevelId, ghost);
        }
      });

      let cancelled = false;
      void session.load(defaultLevelId).then(() => {
        if (cancelled) {
          return;
        }
        const latestState = useAppStore.getState();
        session.setGhostPlayback?.(latestState.ghosts[defaultLevelId] ?? null);
        session.setGuardrailAssist?.(latestState.guardrailAssist);
        session.setCameraPreset?.(latestState.cameraPreset);
        if (session.getPhase() === 'ready') {
          if (titleOpenRef.current) {
            session.setTitleOrbitMode?.(true);
          } else if (autoStart) {
            session.setTitleOrbitMode?.(false);
            session.start();
          }
        }
      });

      return () => {
        cancelled = true;
        commitActiveEndlessRun();
        unsubscribeCompleted();
        unsubscribeSplit();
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
      commitActiveEndlessRun,
      defaultLevelId,
      recordGrowthDelta,
      recordJump,
      recordLanding,
      recordLevelGhost,
      recordRespawn,
      resetTelemetryMetrics,
      sessionFactory,
      setLatestSplit,
    ],
  );

  const handleTouchMove = useCallback((x: number, z: number) => {
    sessionRef.current?.setTouchMove(x, z);
  }, []);

  const handleTouchJump = useCallback((pressed: boolean) => {
    sessionRef.current?.setTouchJump(pressed);
  }, []);

  const handleTouchDash = useCallback((pressed: boolean) => {
    sessionRef.current?.setTouchDash?.(pressed);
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

  const handleLaunchFromTitle = () => {
    setTitleOpen(false);
    titleOpenRef.current = false;
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    setGrowthOpen(false);
    setEndlessOpen(false);
    setWorkshopOpen(false);
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    session.unlockAudio?.();
    session.playUiClick?.();
    session.setTitleOrbitMode?.(false);
    const currentPhase = session.getPhase();
    if (currentPhase === 'ready') {
      session.start();
    } else if (currentPhase === 'paused') {
      session.resume();
    }
  };

  const handleReturnToTitle = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    commitActiveEndlessRun();
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    setGrowthOpen(false);
    setEndlessOpen(false);
    setWorkshopOpen(false);
    pausedByModalRef.current = false;
    setTitleOpen(true);
    titleOpenRef.current = true;
    session?.setTitleOrbitMode?.(true);
  };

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
      if (session.getPhase() === 'ready') {
        if (titleOpenRef.current) {
          session.setTitleOrbitMode?.(true);
        } else if (autoStart) {
          session.setTitleOrbitMode?.(false);
          session.start();
        }
      }
    });
  };

  const handleToggleEngineMount = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.currentTarget.blur();
    const nextMounted = !canvasMounted;
    if (!nextMounted) {
      commitActiveEndlessRun();
    }
    setCanvasMounted(nextMounted);
    if (!nextMounted) {
      setTitleOpen(false);
      titleOpenRef.current = false;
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
    const wasOtherModalOpen = growthOpen || endlessOpen || workshopOpen;
    setSettingsOpen(false);
    setGrowthOpen(false);
    setEndlessOpen(false);
    setWorkshopOpen(false);
    if (!titleOpen && session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!wasOtherModalOpen) {
      pausedByModalRef.current = false;
    }
    setLevelSelectOpen(true);
  };

  const handleCloseLevelSelect = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setLevelSelectOpen(false);
    if (!titleOpen && pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleOpenGrowth = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    const wasOtherModalOpen = levelSelectOpen || endlessOpen || workshopOpen;
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    setEndlessOpen(false);
    setWorkshopOpen(false);
    if (!titleOpen && session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!wasOtherModalOpen) {
      pausedByModalRef.current = false;
    }
    setGrowthOpen(true);
  };

  const handleCloseGrowth = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setGrowthOpen(false);
    if (!titleOpen && pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleOpenEndless = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    const wasOtherModalOpen = levelSelectOpen || growthOpen || workshopOpen;
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    setGrowthOpen(false);
    setWorkshopOpen(false);
    if (!titleOpen && session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!wasOtherModalOpen) {
      pausedByModalRef.current = false;
    }
    setEndlessOpen(true);
  };

  const handleCloseEndless = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setEndlessOpen(false);
    if (!titleOpen && pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleOpenWorkshop = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    const wasOtherModalOpen = levelSelectOpen || growthOpen || endlessOpen;
    setSettingsOpen(false);
    setLevelSelectOpen(false);
    setGrowthOpen(false);
    setEndlessOpen(false);
    if (!titleOpen && session && session.getPhase() === 'playing') {
      session.pause();
      pausedByModalRef.current = true;
    } else if (!wasOtherModalOpen) {
      pausedByModalRef.current = false;
    }
    setWorkshopOpen(true);
  };

  const handleCloseWorkshop = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    setWorkshopOpen(false);
    if (!titleOpen && pausedByModalRef.current && session && session.getPhase() === 'paused') {
      session.resume();
    }
    pausedByModalRef.current = false;
  };

  const handleResetSave = () => {
    const session = sessionRef.current;
    session?.playUiClick?.();
    clearActiveEndlessRun();
    setPlaytestingWorkshop(false);
    resetSaveData();
    pausedByModalRef.current = false;
    setGrowthOpen(false);
    setLevelSelectOpen(false);
    setSettingsOpen(false);
    setEndlessOpen(false);
    setWorkshopOpen(false);
    resetTelemetryMetrics();
    setLatestSplit(null);
    if (session) {
      session.setGhostPlayback?.(null);
      session.setTouchSensitivity?.(useAppStore.getState().touchSensitivity);
      session.setGuardrailAssist?.(useAppStore.getState().guardrailAssist);
      session.setCameraPreset?.(useAppStore.getState().cameraPreset);
      void session.load(defaultLevelId).then(() => {
        session.setGuardrailAssist?.(useAppStore.getState().guardrailAssist);
        session.setCameraPreset?.(useAppStore.getState().cameraPreset);
        if (session.getPhase() === 'ready') {
          if (titleOpenRef.current) {
            session.setTitleOrbitMode?.(true);
          } else if (autoStart) {
            session.setTitleOrbitMode?.(false);
            session.start();
          }
        }
      });
    }
  };

  const launchTargetLevel = useCallback(
    (
      targetLevelId: string,
      options?: { preserveEndless?: boolean; preserveWorkshopPlaytest?: boolean },
    ) => {
      const session = sessionRef.current;
      if (!session) {
        return;
      }
      if (!options?.preserveEndless) {
        clearActiveEndlessRun();
      }
      if (!options?.preserveWorkshopPlaytest) {
        setPlaytestingWorkshop(false);
      }
      session.unlockAudio?.();
      session.playUiClick?.();
      pausedByModalRef.current = false;
      setTitleOpen(false);
      titleOpenRef.current = false;
      session.setTitleOrbitMode?.(false);
      setLevelSelectOpen(false);
      setGrowthOpen(false);
      setSettingsOpen(false);
      setEndlessOpen(false);
      setWorkshopOpen(false);
      resetTelemetryMetrics();
      setLatestSplit(null);
      void session.load(targetLevelId).then(() => {
        const latestState = useAppStore.getState();
        session.setGhostPlayback?.(latestState.ghosts[targetLevelId] ?? null);
        session.setGuardrailAssist?.(latestState.guardrailAssist);
        session.setCameraPreset?.(latestState.cameraPreset);
        if (autoStart && session.getPhase() === 'ready') {
          session.start();
        }
      });
    },
    [autoStart, clearActiveEndlessRun, resetTelemetryMetrics, setLatestSplit],
  );

  const handleStartDailyEndless = () => {
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    commitActiveEndlessRun();
    const dailyDateKey = getDailyEndlessDateKey();
    const course = generateEndlessLevel({ seed: dailyDateKey, mode: 'daily' });
    session.registerLevel(course.level);
    activeEndlessRef.current = {
      levelId: course.level.id,
      mode: 'daily',
      dailyDateKey,
      peakDistanceM: 0,
      lastScore: 0,
      recorded: false,
    };
    endlessDistanceRef.current = 0;
    setActiveEndlessMode('daily');
    setEndlessDistanceM(0);
    setPlaytestingWorkshop(false);
    launchTargetLevel(course.level.id, { preserveEndless: true });
  };

  const handleStartFreeEndless = ({
    theme,
    seed,
  }: {
    theme: EndlessThemeChoice;
    seed: string;
  }) => {
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    commitActiveEndlessRun();
    const course = generateEndlessLevel({ seed, mode: 'free', theme });
    session.registerLevel(course.level);
    activeEndlessRef.current = {
      levelId: course.level.id,
      mode: 'free',
      peakDistanceM: 0,
      lastScore: 0,
      recorded: false,
    };
    endlessDistanceRef.current = 0;
    setActiveEndlessMode('free');
    setEndlessDistanceM(0);
    setPlaytestingWorkshop(false);
    launchTargetLevel(course.level.id, { preserveEndless: true });
  };

  const handleSaveWorkshopLevel = (config: LevelConfig) => {
    saveCustomLevel({
      id: config.id,
      name: config.name,
      config,
    });
  };

  const handlePlaytestWorkshop = (config: LevelConfig) => {
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    clearActiveEndlessRun();
    setWorkshopDraft(config);
    session.registerLevel(config);
    setPlaytestingWorkshop(true);
    launchTargetLevel(config.id, { preserveWorkshopPlaytest: true });
  };

  const handleSelectLevel = (targetLevelId: string) => {
    const store = useAppStore.getState();
    const record = store.levelRecords[targetLevelId];
    if (!record?.unlocked) {
      return;
    }
    launchTargetLevel(targetLevelId);
  };

  const handleFreePlayLevel = useCallback(
    (targetLevelId: string) => {
      // 自由试玩直接加载指定关卡，不修改 levelRecords 主线解锁进度
      launchTargetLevel(targetLevelId);
    },
    [launchTargetLevel],
  );

  const activeLevelId = currentLevelId ?? levelProgress?.levelId ?? defaultLevelId;
  const nextLevelId = getNextLevelId(activeLevelId);
  const nextLevelMeta = nextLevelId
    ? (BUILTIN_LEVEL_CATALOG.find((item) => item.id === nextLevelId) ?? null)
    : null;
  const unlockedLevelCount = getUnlockedLevelCount(levelRecords, BUILTIN_LEVEL_CATALOG);
  const totalEarnedStars = getTotalEarnedStars(levelRecords, BUILTIN_LEVEL_CATALOG);
  const maxStars = BUILTIN_LEVEL_CATALOG.length * 3;
  const unlockedAchievementCount = Object.keys(achievements).length;
  const hasStartedProgress =
    phase === 'paused' || unlockedLevelCount > 1 || totalEarnedStars > 0 || stats.totalClears > 0;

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
  const touchDisabled = !canvasMounted || titleOpen || phase !== 'playing';
  const touchControlsVisible =
    touchVisible && !titleOpen && canvasMounted && phase !== 'failed' && phase !== 'completed';
  const effectiveAbilityHud = abilityHud ?? {
    speedMps: 0,
    boostActive: false,
    dashCooldownRatio: 1,
    dashReady: true,
    magnetRemainingMs: 0,
    shieldActive: false,
    cameraPreset,
  };
  const showSpeedOverlay =
    canvasMounted &&
    !titleOpen &&
    phase === 'playing' &&
    !levelSelectOpen &&
    !growthOpen &&
    !settingsOpen &&
    !endlessOpen &&
    !workshopOpen;
  const todayDailyKey = getDailyEndlessDateKey();
  const isTodayDailyRecord = endlessRecord.dailyDateKey === todayDailyKey;
  const todayDailyBestDistanceM = isTodayDailyRecord ? endlessRecord.dailyBestDistanceM : 0;
  const todayDailyBestScore = isTodayDailyRecord ? endlessRecord.dailyBestScore : 0;
  const activeEndlessBestM =
    activeEndlessMode === 'daily' && isTodayDailyRecord
      ? endlessRecord.dailyBestDistanceM
      : endlessRecord.bestDistanceM;
  const isBuiltinLevel = BUILTIN_LEVEL_CATALOG.some((item) => item.id === activeLevelId);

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
          locale={locale}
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
        {!titleOpen && (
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
            locale={locale}
            gamepadConnected={gamepadConnected}
            unlockedLevelCount={unlockedLevelCount}
            totalLevelCount={BUILTIN_LEVEL_CATALOG.length}
            unlockedAchievementCount={unlockedAchievementCount}
            totalAchievementCount={ACHIEVEMENT_DEFINITIONS.length}
            onOpenLevelSelect={handleOpenLevelSelect}
            onOpenGrowth={handleOpenGrowth}
            endlessDistanceM={activeEndlessMode !== null ? endlessDistanceM : null}
            endlessBestDistanceM={activeEndlessBestM}
            onReturnToWorkshop={playtestingWorkshop ? handleOpenWorkshop : undefined}
            onCycleQuality={handleCycleQuality}
            onCycleBallSkin={handleCycleBallSkin}
            onToggleMute={handleToggleMute}
            onToggleSettings={() => {
              sessionRef.current?.playUiClick?.();
              setSettingsOpen((prev) => !prev);
            }}
          />
        )}

        <SaveNoticeBanner
          notice={saveNotice}
          tone={saveNoticeTone}
          locale={locale}
          onDismiss={dismissSaveNotice}
        />

        {!titleOpen && (
          <AchievementToast
            achievement={activeAchievementToast}
            reducedMotion={reducedMotion}
            locale={locale}
            onDismiss={dismissAchievementToast}
          />
        )}

        {canvasMounted && !titleOpen && (
          <SplitDeltaToast split={latestSplit} locale={locale} reducedMotion={reducedMotion} />
        )}

        {canvasMounted && !titleOpen && (
          <RobotGuideToast message={robotMessage} reducedMotion={reducedMotion} />
        )}

        <TitleOverlay
          open={canvasMounted && titleOpen && !isInitFailure && phase !== 'loading'}
          locale={locale}
          reducedMotion={reducedMotion}
          unlockedLevelCount={unlockedLevelCount}
          totalLevelCount={BUILTIN_LEVEL_CATALOG.length}
          totalEarnedStars={totalEarnedStars}
          maxStars={maxStars}
          unlockedAchievementCount={unlockedAchievementCount}
          totalAchievementCount={ACHIEVEMENT_DEFINITIONS.length}
          hasStartedProgress={hasStartedProgress}
          isLoading={phase === 'loading'}
          onLaunch={handleLaunchFromTitle}
          onOpenLevelSelect={handleOpenLevelSelect}
          onOpenGrowth={handleOpenGrowth}
          onOpenSettings={() => {
            sessionRef.current?.playUiClick?.();
            setSettingsOpen((prev) => !prev);
          }}
          onToggleLocale={() => {
            sessionRef.current?.playUiClick?.();
            setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN');
          }}
          onOpenShowcase={onOpenShowcase}
          onFreePlayChapter2={() => handleFreePlayLevel('orbit-06')}
          onOpenEndless={handleOpenEndless}
          onOpenWorkshop={handleOpenWorkshop}
        />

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
          guardrailAssist={guardrailAssist}
          cameraPreset={cameraPreset}
          touchLayout={touchLayout}
          touchSensitivity={touchSensitivity}
          telemetry={{ landingCount, jumpCount, respawnCount }}
          onUpdateAudio={handleUpdateAudio}
          onSelectQuality={(preset) => setQualityPreset(preset)}
          onSelectBallSkin={(skinId) => setBallSkinId(skinId)}
          onToggleGuardrailAssist={() => setGuardrailAssist(!guardrailAssist)}
          onSelectCameraPreset={(preset) => setCameraPreset(preset)}
          onSelectTouchLayout={(layout) => setTouchLayout(layout)}
          onChangeTouchSensitivity={(sensitivity) => setTouchSensitivity(sensitivity)}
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
              <span>{t.loading.eyebrow}</span>
            </div>
            <h1 className="sr-card-title">{t.loading.title}</h1>
            <p className="sr-card-desc">{t.loading.desc}</p>
          </section>
        )}

        {canvasMounted &&
          phase === 'paused' &&
          !titleOpen &&
          !levelSelectOpen &&
          !growthOpen &&
          !endlessOpen &&
          !workshopOpen && (
          <PauseOverlay
            elapsedMs={elapsedMs}
            levelProgress={levelProgress}
            scoreHud={scoreHud}
            reducedMotion={reducedMotion}
            locale={locale}
            onResume={() => handleTogglePause()}
            onRestart={() => handleRestart()}
            onOpenLevelSelect={handleOpenLevelSelect}
            onReturnToTitle={handleReturnToTitle}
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
              <span>{t.initError.badge}</span>
            </div>
            <h1 className="sr-error-title">{t.initError.title}</h1>
            <p className="sr-error-message">{t.initError.desc}</p>
            <pre className="sr-error-detail" data-testid="engine-error-message">
              {errorMessage}
            </pre>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleRetryInit}
              >
                {t.initError.retryBtn}
              </button>
              <button
                type="button"
                className="sr-btn sr-btn-secondary"
                onClick={handleToggleEngineMount}
              >
                {t.initError.exitBtn}
              </button>
            </div>
          </section>
        )}

        {isGameplayFailure && !titleOpen && scoreHud.failureSummary && (
          <FailureOverlay
            summary={scoreHud.failureSummary}
            reducedMotion={reducedMotion}
            locale={locale}
            onContinue={handleContinueFromFailure}
            onRestart={() => handleRestart()}
          />
        )}

        {canvasMounted &&
          !titleOpen &&
          phase === 'completed' &&
          scoreHud.settlement &&
          settlementVisible &&
          !levelSelectOpen &&
          !growthOpen &&
          !endlessOpen &&
          !workshopOpen && (
            <SettlementOverlay
              settlement={scoreHud.settlement}
              reducedMotion={reducedMotion}
              locale={locale}
              nextLevel={nextLevelMeta ? { id: nextLevelMeta.id, name: nextLevelMeta.name } : null}
              isFinalCampaignLevel={nextLevelMeta === null && isBuiltinLevel}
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
          locale={locale}
          onSelectLevel={handleSelectLevel}
          onFreePlayLevel={handleFreePlayLevel}
          onOpenEndless={handleOpenEndless}
          onOpenWorkshop={handleOpenWorkshop}
          onClose={handleCloseLevelSelect}
        />

        <EndlessModal
          open={endlessOpen}
          locale={locale}
          reducedMotion={reducedMotion}
          dailySeed={todayDailyKey}
          bestDistanceM={endlessRecord.bestDistanceM}
          bestScore={endlessRecord.bestScore}
          dailyBestDistanceM={todayDailyBestDistanceM}
          dailyBestScore={todayDailyBestScore}
          totalRuns={endlessRecord.runsPlayed}
          onStartDaily={handleStartDailyEndless}
          onStartFree={handleStartFreeEndless}
          onClose={handleCloseEndless}
        />

        <LevelWorkshopModal
          open={workshopOpen}
          locale={locale}
          reducedMotion={reducedMotion}
          initialDraft={workshopDraft}
          savedLevels={customLevels}
          onDraftChange={setWorkshopDraft}
          onSaveLevel={handleSaveWorkshopLevel}
          onDeleteSavedLevel={deleteCustomLevel}
          onPlaytest={handlePlaytestWorkshop}
          onClose={handleCloseWorkshop}
        />

        <GrowthModal
          open={growthOpen}
          achievements={achievements}
          unlockedSkinIds={unlockedSkinIds}
          selectedSkinId={ballSkinId}
          stats={stats}
          totalStars={totalEarnedStars}
          reducedMotion={reducedMotion}
          locale={locale}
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
              <span>{t.exited.eyebrow}</span>
            </div>
            <h1 className="sr-card-title">{t.exited.title}</h1>
            <p className="sr-card-desc">{t.exited.desc}</p>
            <div className="sr-error-actions">
              <button
                type="button"
                className="sr-btn sr-btn-primary"
                onClick={handleToggleEngineMount}
              >
                {t.exited.enterBtn}
              </button>
            </div>
          </section>
        )}

        <SpeedOverlay
          visible={showSpeedOverlay}
          abilityHud={effectiveAbilityHud}
          reducedMotion={reducedMotion}
          locale={locale}
          touchOffset={touchControlsVisible && touchLayout === 'right-jump'}
        />

        <TouchControls
          visible={touchControlsVisible}
          disabled={touchDisabled}
          reducedMotion={reducedMotion}
          layout={touchLayout}
          locale={locale}
          dashReady={effectiveAbilityHud.dashReady}
          dashCooldownRatio={effectiveAbilityHud.dashCooldownRatio}
          readMotion={readJoystickMotion}
          onMove={handleTouchMove}
          onJumpChange={handleTouchJump}
          onDashChange={handleTouchDash}
        />

        {controlsHintContextActive && (
          <div
            className={`sr-controls-hint-pill ${showControlsHint ? 'sr-controls-hint-visible' : 'sr-controls-hint-hidden'}`}
            data-testid="controls-hint-pill"
            data-visible={showControlsHint ? 'true' : 'false'}
            aria-hidden={!showControlsHint}
          >
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">{t.controlsHint.moveKey}</kbd> {t.controlsHint.moveLabel}
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">{t.controlsHint.jumpKey}</kbd>
              {locale === 'en-US' ? ' ' : ''}
              {t.controlsHint.jumpLabel}
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">{t.controlsHint.restartKey}</kbd> {t.controlsHint.restartLabel}
            </span>
            <span className="sr-controls-hint-sep" aria-hidden="true">
              {' · '}
            </span>
            <span className="sr-controls-hint-item">
              <kbd className="sr-kbd">{t.controlsHint.pauseKey}</kbd> {t.controlsHint.pauseLabel}
            </span>
          </div>
        )}

        {!titleOpen && (
          <footer className="sr-bottombar" aria-label={t.dock.ariaLabel}>
            <div className="sr-control-bar sr-arcade-dock">
              <div className="sr-dock-primary-group">
                <button
                  type="button"
                  className="sr-btn sr-btn-primary sr-btn-sm sr-dock-btn"
                  disabled={
                    !canvasMounted || (phase !== 'playing' && phase !== 'paused' && phase !== 'ready')
                  }
                  onClick={handleTogglePause}
                >
                  {phase === 'playing'
                    ? t.dock.pause
                    : phase === 'paused'
                      ? t.dock.resume
                      : t.dock.start}
                </button>
                <button
                  type="button"
                  className="sr-btn sr-btn-secondary sr-btn-sm sr-dock-btn"
                  data-testid="restart-level-btn"
                  aria-label={t.dock.restartAria}
                  title={t.dock.restartTitle}
                  disabled={!canvasMounted || phase === 'loading' || phase === 'disposed'}
                  onClick={handleRestart}
                >
                  {t.dock.restart}
                </button>
                <button
                  type="button"
                  className={`sr-dock-chip sr-dock-guardrail-chip ${guardrailAssist ? 'sr-dock-guardrail-active' : ''}`}
                  data-testid="toggle-guardrail-assist-btn"
                  title={t.dock.guardrailAssistTitle}
                  aria-pressed={guardrailAssist}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    sessionRef.current?.playUiClick?.();
                    setGuardrailAssist(!guardrailAssist);
                  }}
                >
                  {guardrailAssist ? t.dock.guardrailAssistOn : t.dock.guardrailAssistOff}
                </button>
                <button
                  type="button"
                  className="sr-dock-chip sr-dock-camera-chip"
                  data-testid="cycle-camera-btn"
                  title={t.camera.dockTitle}
                  onClick={handleCycleCameraPreset}
                >
                  {t.camera.dockBtn(t.camera.presets[cameraPreset])}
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
                  {touchVisible ? t.dock.touchOn : t.dock.touchOff}
                </button>
              </div>
              <span className="sr-control-divider" aria-hidden="true" />
              <div className="sr-dock-utility-group">
                <button
                  type="button"
                  className="sr-dock-chip sr-dock-utility-chip"
                  data-testid="toggle-respawn-mode-btn"
                  title={t.dock.respawnTitle}
                  aria-pressed={respawnMode === 'prompt'}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    handleToggleRespawnMode();
                  }}
                >
                  {respawnMode === 'prompt' ? t.dock.respawnPrompt : t.dock.respawnAuto}
                </button>
                <button
                  type="button"
                  className="sr-dock-chip sr-dock-utility-chip"
                  data-testid="toggle-reduced-motion-btn"
                  aria-pressed={reducedMotion}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    sessionRef.current?.playUiClick?.();
                    setReducedMotion(!reducedMotion);
                  }}
                >
                  {reducedMotion ? t.dock.reducedMotionOn : t.dock.reducedMotionOff}
                </button>
                {onOpenShowcase && (
                  <button
                    type="button"
                    className="sr-dock-chip sr-dock-utility-chip"
                    data-testid="open-showcase-btn"
                    title={t.dock.showcaseTitle}
                    onClick={(event) => {
                      event.currentTarget.blur();
                      sessionRef.current?.playUiClick?.();
                      onOpenShowcase();
                    }}
                  >
                    {t.dock.showcaseBtn}
                  </button>
                )}
                <button
                  type="button"
                  className="sr-dock-chip sr-dock-utility-chip"
                  data-testid="toggle-engine-mount-btn"
                  onClick={handleToggleEngineMount}
                >
                  {canvasMounted ? t.dock.exitEngine : t.dock.enterEngine}
                </button>
                <button
                  type="button"
                  className={`sr-dock-chip sr-dock-utility-chip sr-dock-telemetry-toggle ${telemetryOpen ? 'sr-dock-chip-active' : ''}`}
                  data-testid="toggle-telemetry-btn"
                  aria-expanded={telemetryOpen}
                  title={telemetryOpen ? t.dock.telemetryCollapseTitle : t.dock.telemetryExpandTitle}
                  onClick={(event) => {
                    event.currentTarget.blur();
                    sessionRef.current?.playUiClick?.();
                    setTelemetryOpen((prev) => !prev);
                  }}
                >
                  {t.dock.telemetryBtn}
                </button>
                <span
                  className={`sr-dock-telemetry ${telemetryOpen ? 'sr-dock-telemetry-expanded' : 'sr-dock-telemetry-collapsed'}`}
                  data-testid="dock-telemetry-readout"
                  data-expanded={telemetryOpen ? 'true' : 'false'}
                  aria-label={t.dock.telemetryAria}
                >
                  <span data-testid="landing-counter">{t.dock.landingCount(landingCount)}</span>
                  <span data-testid="jump-counter">{t.dock.jumpCount(jumpCount)}</span>
                  <span data-testid="respawn-counter">{t.dock.respawnCount(respawnCount)}</span>
                  <span>Style v{STYLE_VERSION}</span>
                </span>
              </div>
            </div>
          </footer>
        )}
      </div>
    </main>
  );
}
