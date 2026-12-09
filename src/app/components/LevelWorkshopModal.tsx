import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  GUARDRAIL_SIDE_MODES,
  type CustomLevelEntry,
  type GuardrailSideMode,
  type LevelConfig,
  type Locale,
  type PlatformConfig,
  type Vec3,
  type WorkshopBlockType,
  type WorkshopValidationResult,
} from '@/game/contracts';
import {
  WORKSHOP_TEMPLATES,
  addWorkshopElement,
  createWorkshopDraft,
  createWorkshopElementId,
  createWorkshopHistory,
  decodeLevelShareCode,
  deleteWorkshopElement,
  encodeLevelShareCode,
  pushWorkshopDraft,
  redoWorkshop,
  snapToWorkshopGrid,
  undoWorkshop,
  validateWorkshopDraft,
  type WorkshopHistory,
  type WorkshopTemplateId,
} from '@/game/core';
import { getUiText } from '@/app/i18n/translations';

export interface LevelWorkshopModalProps {
  open: boolean;
  locale?: Locale;
  reducedMotion: boolean;
  initialDraft?: LevelConfig | null;
  savedLevels?: readonly CustomLevelEntry[];
  encodeShareCode?: (config: LevelConfig) => string;
  decodeShareCode?: (input: string) => WorkshopValidationResult;
  onDraftChange?: (config: LevelConfig) => void;
  onSaveLevel?: (config: LevelConfig) => void;
  onDeleteSavedLevel?: (id: string) => void;
  onPlaytest: (config: LevelConfig) => void;
  onClose: () => void;
}

type WorkshopSelection =
  | { kind: 'spawn' }
  | { kind: 'goal' }
  | { kind: 'platform'; id: string }
  | { kind: 'pad'; id: string }
  | { kind: 'coin'; id: string }
  | { kind: 'powerup'; id: string }
  | { kind: 'checkpoint'; id: string }
  | { kind: 'obstacle'; id: string };

interface DragState {
  selection: WorkshopSelection;
  originSnapshot: LevelConfig;
  moved: boolean;
  offsetX: number;
  offsetZ: number;
}

const CANVAS_GRID_STEP = 1;

function cloneLevelConfig(config: LevelConfig): LevelConfig {
  return JSON.parse(JSON.stringify(config)) as LevelConfig;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function getPlatformTopY(platform: PlatformConfig): number {
  if (platform.type === 'ramp') {
    return platform.position[1];
  }
  return platform.position[1] + platform.size[1] / 2;
}

function findAnchorPlatform(
  config: LevelConfig,
  selection: WorkshopSelection | null,
): PlatformConfig | null {
  if (selection?.kind === 'platform') {
    const match = config.platforms.find((p) => p.id === selection.id);
    if (match) {
      return match;
    }
  }
  return config.platforms[0] ?? null;
}

function getSelectionPosition(config: LevelConfig, selection: WorkshopSelection): Vec3 | null {
  switch (selection.kind) {
    case 'spawn':
      return config.spawn;
    case 'goal':
      return config.goal.position;
    case 'platform':
      return config.platforms.find((p) => p.id === selection.id)?.position ?? null;
    case 'pad':
      return config.pads.find((p) => p.id === selection.id)?.position ?? null;
    case 'coin':
      return config.coins.find((c) => c.id === selection.id)?.position ?? null;
    case 'powerup':
      return config.powerups.find((p) => p.id === selection.id)?.position ?? null;
    case 'checkpoint':
      return config.checkpoints.find((c) => c.id === selection.id)?.position ?? null;
    case 'obstacle':
      return config.obstacles.find((o) => o.id === selection.id)?.position ?? null;
  }
}

function updateSelectionPosition(
  config: LevelConfig,
  selection: WorkshopSelection,
  nextPos: Vec3,
): LevelConfig {
  switch (selection.kind) {
    case 'spawn':
      return { ...config, spawn: nextPos };
    case 'goal':
      return { ...config, goal: { ...config.goal, position: nextPos } };
    case 'platform':
      return {
        ...config,
        platforms: config.platforms.map((p) =>
          p.id === selection.id ? { ...p, position: nextPos } : p,
        ),
      };
    case 'pad':
      return {
        ...config,
        pads: config.pads.map((p) => (p.id === selection.id ? { ...p, position: nextPos } : p)),
      };
    case 'coin':
      return {
        ...config,
        coins: config.coins.map((c) => (c.id === selection.id ? { ...c, position: nextPos } : c)),
      };
    case 'powerup':
      return {
        ...config,
        powerups: config.powerups.map((p) =>
          p.id === selection.id ? { ...p, position: nextPos } : p,
        ),
      };
    case 'checkpoint':
      return {
        ...config,
        checkpoints: config.checkpoints.map((c) =>
          c.id === selection.id ? { ...c, position: nextPos } : c,
        ),
      };
    case 'obstacle':
      return {
        ...config,
        obstacles: config.obstacles.map((o) =>
          o.id === selection.id ? { ...o, position: nextPos } : o,
        ),
      };
  }
}

function computeBlueprintBounds(config: LevelConfig): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let minX = Math.min(config.spawn[0], config.goal.position[0]) - 6;
  let maxX = Math.max(config.spawn[0], config.goal.position[0]) + 6;
  let minZ = Math.min(config.spawn[2], config.goal.position[2]) - 6;
  let maxZ = Math.max(config.spawn[2], config.goal.position[2]) + 6;

  for (const p of config.platforms) {
    minX = Math.min(minX, p.position[0] - p.size[0] / 2 - 4);
    maxX = Math.max(maxX, p.position[0] + p.size[0] / 2 + 4);
    minZ = Math.min(minZ, p.position[2] - p.size[2] / 2 - 4);
    maxZ = Math.max(maxZ, p.position[2] + p.size[2] / 2 + 4);
  }
  for (const c of config.coins) {
    minX = Math.min(minX, c.position[0] - 4);
    maxX = Math.max(maxX, c.position[0] + 4);
    minZ = Math.min(minZ, c.position[2] - 4);
    maxZ = Math.max(maxZ, c.position[2] + 4);
  }
  for (const o of config.obstacles) {
    minX = Math.min(minX, o.position[0] - 5);
    maxX = Math.max(maxX, o.position[0] + 5);
    minZ = Math.min(minZ, o.position[2] - 5);
    maxZ = Math.max(maxZ, o.position[2] + 5);
  }

  return { minX, maxX, minZ, maxZ };
}

function selectionKindForBlock(blockType: Exclude<WorkshopBlockType, 'goal'>): WorkshopSelection['kind'] {
  switch (blockType) {
    case 'box':
    case 'ramp':
    case 'moving':
    case 'collapsing':
      return 'platform';
    case 'boost':
    case 'jump':
      return 'pad';
    case 'coin':
      return 'coin';
    case 'magnet':
    case 'shield':
      return 'powerup';
    case 'checkpoint':
      return 'checkpoint';
    case 'bumper':
    case 'spinner':
    case 'laser':
      return 'obstacle';
  }
}

function LevelWorkshopModalContent({
  locale = 'zh-CN',
  reducedMotion,
  initialDraft,
  savedLevels = [],
  encodeShareCode = encodeLevelShareCode,
  decodeShareCode = decodeLevelShareCode,
  onDraftChange,
  onSaveLevel,
  onDeleteSavedLevel,
  onPlaytest,
  onClose,
}: Omit<LevelWorkshopModalProps, 'open'>) {
  const t = getUiText(locale);
  const initialTemplateId: WorkshopTemplateId = WORKSHOP_TEMPLATES[0]?.id ?? 'starter-hyperway';

  const [history, setHistory] = useState<WorkshopHistory>(() =>
    createWorkshopHistory(
      initialDraft ? cloneLevelConfig(initialDraft) : createWorkshopDraft(initialTemplateId),
    ),
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<WorkshopTemplateId>(initialTemplateId);
  const [selection, setSelection] = useState<WorkshopSelection | null>(() => {
    const startDraft = initialDraft ?? createWorkshopDraft(initialTemplateId);
    const firstPlat = startDraft.platforms[0];
    return firstPlat ? { kind: 'platform', id: firstPlat.id } : { kind: 'spawn' };
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{
    status: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [savedToastVisible, setSavedToastVisible] = useState(false);
  const [zoom, setZoom] = useState(1);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastSyncedDraftRef = useRef<LevelConfig>(history.present);

  const draft = history.present;

  useEffect(() => {
    if (draft === lastSyncedDraftRef.current) {
      return;
    }
    lastSyncedDraftRef.current = draft;
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);

  const commitDraft = useCallback((updater: (prev: LevelConfig) => LevelConfig) => {
    setHistory((prev) => {
      const next = updater(prev.present);
      if (next === prev.present) {
        return prev;
      }
      return pushWorkshopDraft(prev, next);
    });
  }, []);

  const replacePresentWithoutHistory = useCallback((next: LevelConfig) => {
    setHistory((prev) => ({
      ...prev,
      present: next,
    }));
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoWorkshop(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoWorkshop(prev));
  }, []);

  const validation = useMemo(() => validateWorkshopDraft(draft), [draft]);

  const shareCode = useMemo(() => {
    try {
      return encodeShareCode(validation.config ?? draft);
    } catch {
      return '';
    }
  }, [draft, encodeShareCode, validation.config]);

  const bounds = useMemo(() => computeBlueprintBounds(draft), [draft]);
  const viewBox = useMemo(() => {
    const rawW = Math.max(26, bounds.maxX - bounds.minX);
    const rawH = Math.max(36, bounds.maxZ - bounds.minZ);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = -(bounds.minZ + bounds.maxZ) / 2;
    const vw = rawW / zoom;
    const vh = rawH / zoom;
    return {
      x: cx - vw / 2,
      y: cy - vh / 2,
      w: vw,
      h: vh,
    };
  }, [bounds, zoom]);

  const clientToWorldXZ = useCallback(
    (clientX: number, clientY: number): { x: number; z: number } | null => {
      const svg = svgRef.current;
      if (!svg) {
        return null;
      }
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return null;
      }
      const scale = Math.min(rect.width / viewBox.w, rect.height / viewBox.h);
      const renderedW = viewBox.w * scale;
      const renderedH = viewBox.h * scale;
      const padX = (rect.width - renderedW) / 2;
      const padY = (rect.height - renderedH) / 2;
      const svgX = viewBox.x + (clientX - rect.left - padX) / scale;
      const svgY = viewBox.y + (clientY - rect.top - padY) / scale;
      return { x: svgX, z: -svgY };
    },
    [viewBox],
  );

  const handleStartDrag = (
    event: React.PointerEvent<SVGGElement>,
    target: WorkshopSelection,
  ) => {
    event.stopPropagation();
    setSelection(target);
    const worldPt = clientToWorldXZ(event.clientX, event.clientY);
    const currentPos = getSelectionPosition(draft, target);
    if (!worldPt || !currentPos) {
      return;
    }
    dragRef.current = {
      selection: target,
      originSnapshot: cloneLevelConfig(draft),
      moved: false,
      offsetX: currentPos[0] - worldPt.x,
      offsetZ: currentPos[2] - worldPt.z,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const worldPt = clientToWorldXZ(event.clientX, event.clientY);
    const currentPos = getSelectionPosition(draft, drag.selection);
    if (!worldPt || !currentPos) {
      return;
    }
    const snappedX = snapToWorkshopGrid(worldPt.x + drag.offsetX, CANVAS_GRID_STEP);
    const snappedZ = snapToWorkshopGrid(worldPt.z + drag.offsetZ, CANVAS_GRID_STEP);
    if (snappedX === currentPos[0] && snappedZ === currentPos[2]) {
      return;
    }
    drag.moved = true;
    const updated = updateSelectionPosition(draft, drag.selection, [
      snappedX,
      currentPos[1],
      snappedZ,
    ]);
    replacePresentWithoutHistory(updated);
  };

  const handleCanvasPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.moved) {
      return;
    }
    setHistory((prev) => {
      const nextPast = [...prev.past, drag.originSnapshot];
      if (nextPast.length > prev.maxEntries) {
        nextPast.splice(0, nextPast.length - prev.maxEntries);
      }
      return {
        past: nextPast,
        present: prev.present,
        future: [],
        maxEntries: prev.maxEntries,
      };
    });
  };

  const handleTemplateSwitch = (templateId: WorkshopTemplateId) => {
    setSelectedTemplateId(templateId);
    const nextConfig = createWorkshopDraft(templateId);
    commitDraft(() => nextConfig);
    setSelection(
      nextConfig.platforms[0]
        ? { kind: 'platform', id: nextConfig.platforms[0].id }
        : { kind: 'spawn' },
    );
  };

  const handleAddBlock = (blockType: Exclude<WorkshopBlockType, 'goal'>) => {
    const newId = createWorkshopElementId(draft, blockType);
    let targetPos: Vec3;

    if (
      blockType === 'box' ||
      blockType === 'ramp' ||
      blockType === 'moving' ||
      blockType === 'collapsing'
    ) {
      const maxEdgeZ = draft.platforms.reduce(
        (acc, p) => Math.max(acc, p.position[2] + p.size[2] / 2),
        0,
      );
      const zPos = snapToWorkshopGrid(maxEdgeZ + 6, CANVAS_GRID_STEP);
      const yPos = blockType === 'ramp' ? 0 : -0.25;
      targetPos = [0, yPos, zPos];
    } else {
      const anchor = findAnchorPlatform(draft, selection);
      const baseX = anchor ? snapToWorkshopGrid(anchor.position[0], CANVAS_GRID_STEP) : 0;
      const topY = anchor ? getPlatformTopY(anchor) : 0;
      const offsetIdx =
        blockType === 'coin'
          ? (draft.coins.length % 5) - 2
          : blockType === 'boost' || blockType === 'jump'
            ? (draft.pads.length % 3) - 1
            : (draft.obstacles.length % 3) - 1;
      const baseZ = anchor
        ? snapToWorkshopGrid(anchor.position[2] + offsetIdx * 2, CANVAS_GRID_STEP)
        : 10;
      const yOffset =
        blockType === 'coin'
          ? 0.75
          : blockType === 'magnet' || blockType === 'shield'
            ? 0.95
            : blockType === 'checkpoint'
              ? 0.5
              : blockType === 'spinner'
                ? 0.5
                : 0;
      targetPos = [baseX, round1(topY + yOffset), baseZ];
    }

    commitDraft((prev) =>
      addWorkshopElement(prev, blockType, targetPos, { id: newId, gridSize: 0.25 }),
    );
    const kind = selectionKindForBlock(blockType);
    if (kind !== 'spawn' && kind !== 'goal') {
      setSelection({ kind, id: newId });
    }
  };

  const handleDeleteSelected = () => {
    if (!selection || selection.kind === 'spawn' || selection.kind === 'goal') {
      return;
    }
    const targetId = selection.id;
    commitDraft((prev) => deleteWorkshopElement(prev, targetId));
    setSelection(null);
  };

  const handleSaveLocally = () => {
    if (!validation.valid || !validation.config) {
      return;
    }
    onSaveLevel?.(validation.config);
    setSavedToastVisible(true);
    window.setTimeout(() => {
      setSavedToastVisible(false);
    }, 2200);
  };

  const handleCopyShareCode = async () => {
    if (!shareCode) {
      return;
    }
    try {
      await navigator.clipboard?.writeText(shareCode);
    } catch {
      // Clipboard API may be unavailable in headless contexts
    }
    setCopiedCode(true);
    window.setTimeout(() => {
      setCopiedCode(false);
    }, 1800);
  };

  const handleImportCode = () => {
    const decoded = decodeShareCode(importText);
    if (!decoded.valid || !decoded.config) {
      setImportFeedback({
        status: 'error',
        message: `${t.workshop.importFailedPrefix}${decoded.errors[0] ?? '无效格式'}`,
      });
      return;
    }
    const importedConfig = cloneLevelConfig(decoded.config);
    commitDraft(() => importedConfig);
    setSelection(
      importedConfig.platforms[0]
        ? { kind: 'platform', id: importedConfig.platforms[0].id }
        : { kind: 'spawn' },
    );
    setImportFeedback({
      status: 'ok',
      message: t.workshop.importSuccess,
    });
  };

  const handlePlaytest = () => {
    if (!validation.valid || !validation.config) {
      return;
    }
    onPlaytest(validation.config);
  };

  // Resolve active inspector item
  const selectedPlatform =
    selection?.kind === 'platform'
      ? (draft.platforms.find((p) => p.id === selection.id) ?? null)
      : null;
  const selectedPad =
    selection?.kind === 'pad' ? (draft.pads.find((p) => p.id === selection.id) ?? null) : null;
  const selectedCoin =
    selection?.kind === 'coin' ? (draft.coins.find((c) => c.id === selection.id) ?? null) : null;
  const selectedPowerup =
    selection?.kind === 'powerup'
      ? (draft.powerups.find((p) => p.id === selection.id) ?? null)
      : null;
  const selectedCheckpoint =
    selection?.kind === 'checkpoint'
      ? (draft.checkpoints.find((c) => c.id === selection.id) ?? null)
      : null;
  const selectedObstacle =
    selection?.kind === 'obstacle'
      ? (draft.obstacles.find((o) => o.id === selection.id) ?? null)
      : null;

  const selectedPos = selection ? getSelectionPosition(draft, selection) : null;
  const canDeleteSelected =
    selection !== null &&
    selection.kind !== 'spawn' &&
    selection.kind !== 'goal' &&
    selectedPos !== null;

  const updateSelectedAxis = (axis: 0 | 1 | 2, rawVal: string) => {
    if (!selection || !selectedPos) {
      return;
    }
    const num = Number(rawVal);
    if (!Number.isFinite(num)) {
      return;
    }
    const nextPos: Vec3 = [selectedPos[0], selectedPos[1], selectedPos[2]];
    nextPos[axis] = num;
    commitDraft((prev) => updateSelectionPosition(prev, selection, nextPos));
  };

  const updateSelectedPlatform = (updater: (p: PlatformConfig) => PlatformConfig) => {
    if (!selectedPlatform) {
      return;
    }
    commitDraft((prev) => ({
      ...prev,
      platforms: prev.platforms.map((p) => (p.id === selectedPlatform.id ? updater(p) : p)),
    }));
  };

  const selectedTypeLabel = (() => {
    if (!selection) {
      return null;
    }
    if (selection.kind === 'spawn') return t.workshop.itemTypes.spawn;
    if (selection.kind === 'goal') return t.workshop.itemTypes.goal;
    if (selectedPlatform) return t.workshop.itemTypes[selectedPlatform.type];
    if (selectedPad) return t.workshop.itemTypes[selectedPad.type];
    if (selectedCoin) return t.workshop.itemTypes.coin;
    if (selectedPowerup) return t.workshop.itemTypes[selectedPowerup.type];
    if (selectedCheckpoint) return t.workshop.itemTypes.checkpoint;
    if (selectedObstacle) return t.workshop.itemTypes[selectedObstacle.type];
    return null;
  })();

  const isSelected = (kind: WorkshopSelection['kind'], id?: string): boolean => {
    if (!selection || selection.kind !== kind) {
      return false;
    }
    if (kind === 'spawn' || kind === 'goal') {
      return true;
    }
    return 'id' in selection && selection.id === id;
  };

  const getTemplateLabel = (tplId: WorkshopTemplateId): string => {
    if (tplId === 'pinball-arena') {
      return t.workshop.templatePinballPlaza;
    }
    return t.workshop.templateStarterSpeedway;
  };

  return (
    <div
      className="sr-modal-backdrop"
      data-testid="workshop-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.section
        className="sr-workshop-modal"
        data-testid="workshop-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t.workshop.ariaLabel}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
      >
        {/* Top Bar */}
        <header className="sr-workshop-topbar">
          <div className="sr-workshop-topbar-left">
            <span className="sr-workshop-title-badge">🛠 {t.workshop.title}</span>
            <input
              type="text"
              className="sr-input sr-workshop-name-input"
              data-testid="workshop-name-input"
              aria-label={t.workshop.levelNameAria}
              placeholder={t.workshop.levelNamePlaceholder}
              maxLength={64}
              value={draft.name ?? ''}
              onChange={(event) => {
                const nextName = event.target.value;
                commitDraft((prev) => ({
                  ...prev,
                  name: nextName.trim().length > 0 ? nextName : undefined,
                }));
              }}
            />
            <select
              className="sr-workshop-template-select"
              data-testid="workshop-template-select"
              aria-label={t.workshop.templateAria}
              value={selectedTemplateId}
              onChange={(event) => handleTemplateSwitch(event.target.value as WorkshopTemplateId)}
            >
              {WORKSHOP_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {getTemplateLabel(tpl.id)}
                </option>
              ))}
            </select>
            {savedToastVisible && (
              <span className="sr-workshop-toast-inline" data-testid="workshop-saved-toast">
                ✓ {t.workshop.savedToast}
              </span>
            )}
          </div>

          <div className="sr-workshop-topbar-actions">
            <button
              type="button"
              className="sr-workshop-tool-btn"
              data-testid="workshop-undo-btn"
              disabled={history.past.length === 0}
              onClick={handleUndo}
            >
              ↶ {t.workshop.undoBtn}
            </button>
            <button
              type="button"
              className="sr-workshop-tool-btn"
              data-testid="workshop-redo-btn"
              disabled={history.future.length === 0}
              onClick={handleRedo}
            >
              ↷ {t.workshop.redoBtn}
            </button>
            <button
              type="button"
              className="sr-workshop-tool-btn"
              data-testid="workshop-save-btn"
              disabled={!validation.valid}
              onClick={handleSaveLocally}
            >
              💾 {t.workshop.saveBtn}
            </button>
            <button
              type="button"
              className={`sr-workshop-tool-btn ${shareOpen ? 'sr-workshop-tool-btn-active' : ''}`}
              data-testid="workshop-share-btn"
              aria-expanded={shareOpen}
              onClick={() => setShareOpen((prev) => !prev)}
            >
              🔗 {t.workshop.shareBtn}
            </button>
            <span
              className={`sr-workshop-validation-pill ${
                validation.valid
                  ? 'sr-workshop-validation-valid'
                  : 'sr-workshop-validation-invalid'
              }`}
              data-testid="workshop-validation-badge"
              data-valid={validation.valid ? 'true' : 'false'}
            >
              {validation.valid
                ? `✅ ${t.workshop.statusValid}`
                : `❌ ${t.workshop.statusErrors(validation.errors.length)}`}
            </span>
            <button
              type="button"
              className="sr-workshop-playtest-btn"
              data-testid="workshop-playtest-btn"
              disabled={!validation.valid}
              onClick={handlePlaytest}
            >
              {t.workshop.playtestBtn}
            </button>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="close-workshop-modal-btn"
              onClick={onClose}
            >
              {t.common.close}
            </button>
          </div>
        </header>

        {/* 3-Column Blueprint Studio Body */}
        <div className="sr-workshop-body">
          {/* Left Column: Palette + Saved Levels */}
          <aside className="sr-workshop-pane" aria-label={t.workshop.paletteTitle}>
            <div className="sr-workshop-pane-header">
              <span>{t.workshop.paletteTitle}</span>
            </div>
            <div className="sr-workshop-pane-scroll">
              <div>
                <h2 className="sr-workshop-palette-section-title">{t.workshop.sectionPlatforms}</h2>
                <div className="sr-workshop-tool-grid">
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-box"
                    onClick={() => handleAddBlock('box')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#39dfff' }} />
                    {t.workshop.toolBox}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-ramp"
                    onClick={() => handleAddBlock('ramp')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#45e6a0' }} />
                    {t.workshop.toolRamp}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-moving"
                    onClick={() => handleAddBlock('moving')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#9165ff' }} />
                    {t.workshop.toolMoving}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-collapsing"
                    onClick={() => handleAddBlock('collapsing')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ffaa44' }} />
                    {t.workshop.toolCollapsing}
                  </button>
                </div>
              </div>

              <div>
                <h2 className="sr-workshop-palette-section-title">
                  {t.workshop.sectionPadsPickups}
                </h2>
                <div className="sr-workshop-tool-grid">
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-boost"
                    onClick={() => handleAddBlock('boost')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#26f2ff' }} />
                    {t.workshop.toolBoost}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-jump"
                    onClick={() => handleAddBlock('jump')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#b48bff' }} />
                    {t.workshop.toolJump}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-coin"
                    onClick={() => handleAddBlock('coin')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ffd35a' }} />
                    {t.workshop.toolCoin}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-magnet"
                    onClick={() => handleAddBlock('magnet')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ffbe3d' }} />
                    {t.workshop.toolMagnet}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-shield"
                    onClick={() => handleAddBlock('shield')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#6cf0ff' }} />
                    {t.workshop.toolShield}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-checkpoint"
                    onClick={() => handleAddBlock('checkpoint')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#45e6a0' }} />
                    {t.workshop.toolCheckpoint}
                  </button>
                </div>
              </div>

              <div>
                <h2 className="sr-workshop-palette-section-title">{t.workshop.sectionHazards}</h2>
                <div className="sr-workshop-tool-grid">
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-bumper"
                    onClick={() => handleAddBlock('bumper')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ff5a9c' }} />
                    {t.workshop.toolBumper}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-spinner"
                    onClick={() => handleAddBlock('spinner')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ff7849' }} />
                    {t.workshop.toolSpinner}
                  </button>
                  <button
                    type="button"
                    className="sr-workshop-palette-btn"
                    data-testid="workshop-add-laser"
                    onClick={() => handleAddBlock('laser')}
                  >
                    <span className="sr-workshop-swatch" style={{ background: '#ff3b6b' }} />
                    {t.workshop.toolLaser}
                  </button>
                </div>
              </div>

              <div>
                <h2 className="sr-workshop-palette-section-title">
                  {t.workshop.sectionSaved} ({savedLevels.length})
                </h2>
                <div className="sr-workshop-saved-list" data-testid="workshop-saved-list">
                  {savedLevels.length === 0 ? (
                    <p className="sr-workshop-empty-note">{t.workshop.noSavedLevels}</p>
                  ) : (
                    savedLevels.map((item) => (
                      <div
                        key={item.id}
                        className="sr-workshop-saved-item"
                        data-testid={`workshop-saved-item-${item.id}`}
                      >
                        <span className="sr-workshop-saved-name" title={item.name}>
                          {item.name}
                        </span>
                        <div className="sr-workshop-saved-actions">
                          <button
                            type="button"
                            className="sr-workshop-mini-btn"
                            data-testid={`workshop-load-saved-${item.id}`}
                            onClick={() => {
                              commitDraft(() => cloneLevelConfig(item.config));
                              setSelection(
                                item.config.platforms[0]
                                  ? { kind: 'platform', id: item.config.platforms[0].id }
                                  : { kind: 'spawn' },
                              );
                            }}
                          >
                            {t.workshop.loadSavedBtn}
                          </button>
                          {onDeleteSavedLevel && (
                            <button
                              type="button"
                              className="sr-workshop-mini-btn sr-workshop-mini-btn-danger"
                              data-testid={`workshop-delete-saved-${item.id}`}
                              onClick={() => onDeleteSavedLevel(item.id)}
                            >
                              {t.workshop.deleteSavedBtn}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </aside>

          {/* Center Column: Interactive 2D Top-Down SVG Blueprint Canvas + Share Panel */}
          <div className="sr-workshop-pane sr-workshop-canvas-pane">
            <div className="sr-workshop-canvas-bar">
              <span>{t.workshop.canvasHint}</span>
              <div className="sr-workshop-legend">
                <span style={{ color: '#45e6a0' }}>{t.workshop.legendSpawn}</span>
                <span style={{ color: '#ffd35a' }}>{t.workshop.legendGoal}</span>
                <span style={{ color: '#39dfff' }}>{t.workshop.legendGuardrail}</span>
              </div>
              <div className="sr-workshop-zoom-controls">
                <button
                  type="button"
                  className="sr-workshop-mini-btn"
                  title={t.workshop.zoomOutTitle}
                  onClick={() => setZoom((z) => Math.max(0.5, round1(z - 0.2)))}
                >
                  −
                </button>
                <button
                  type="button"
                  className="sr-workshop-mini-btn"
                  onClick={() => setZoom(1)}
                >
                  {t.workshop.resetViewBtn}
                </button>
                <button
                  type="button"
                  className="sr-workshop-mini-btn"
                  title={t.workshop.zoomInTitle}
                  onClick={() => setZoom((z) => Math.min(2.4, round1(z + 0.2)))}
                >
                  +
                </button>
              </div>
            </div>

            <div className="sr-workshop-canvas-stage">
              <svg
                ref={svgRef}
                className="sr-workshop-svg"
                data-testid="workshop-canvas"
                role="img"
                aria-label={t.workshop.canvasAria}
                viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
                preserveAspectRatio="xMidYMid meet"
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onClick={(event) => {
                  if (event.target === event.currentTarget) {
                    setSelection(null);
                  }
                }}
              >
                <defs>
                  <pattern id="sr-bp-grid-1m" width="1" height="1" patternUnits="userSpaceOnUse">
                    <path
                      d="M 1 0 L 0 0 0 1"
                      fill="none"
                      stroke="rgba(57, 223, 255, 0.09)"
                      strokeWidth="0.06"
                    />
                  </pattern>
                  <pattern id="sr-bp-grid-5m" width="5" height="5" patternUnits="userSpaceOnUse">
                    <rect width="5" height="5" fill="url(#sr-bp-grid-1m)" />
                    <path
                      d="M 5 0 L 0 0 0 5"
                      fill="none"
                      stroke="rgba(57, 223, 255, 0.2)"
                      strokeWidth="0.1"
                    />
                  </pattern>
                </defs>

                <rect
                  x={viewBox.x - 100}
                  y={viewBox.y - 100}
                  width={viewBox.w + 200}
                  height={viewBox.h + 200}
                  fill="url(#sr-bp-grid-5m)"
                  pointerEvents="none"
                />

                <line
                  x1={viewBox.x - 100}
                  y1={0}
                  x2={viewBox.x + viewBox.w + 100}
                  y2={0}
                  stroke="rgba(145, 101, 255, 0.26)"
                  strokeWidth="0.12"
                  strokeDasharray="0.6 0.6"
                  pointerEvents="none"
                />
                <line
                  x1={0}
                  y1={viewBox.y - 100}
                  x2={0}
                  y2={viewBox.y + viewBox.h + 100}
                  stroke="rgba(145, 101, 255, 0.26)"
                  strokeWidth="0.12"
                  strokeDasharray="0.6 0.6"
                  pointerEvents="none"
                />

                {/* 1. Platforms Layer */}
                {draft.platforms.map((p) => {
                  const selected = isSelected('platform', p.id);
                  const w = p.size[0];
                  const d = p.size[2];
                  const left = p.position[0] - w / 2;
                  const top = -p.position[2] - d / 2;
                  const guardrails: GuardrailSideMode = p.guardrails ?? 'none';
                  const fill =
                    p.type === 'ramp'
                      ? 'rgba(32, 92, 96, 0.68)'
                      : p.type === 'moving'
                        ? 'rgba(72, 48, 128, 0.68)'
                        : p.type === 'collapsing'
                          ? 'rgba(116, 72, 28, 0.66)'
                          : 'rgba(28, 52, 96, 0.72)';
                  const stroke = selected ? '#ffd35a' : 'rgba(130, 186, 255, 0.56)';
                  return (
                    <g
                      key={p.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-platform-${p.id}`}
                      data-guardrails={guardrails}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'platform', id: p.id })}
                    >
                      {p.type === 'moving' && (
                        <line
                          x1={p.position[0] - p.travel[0]}
                          y1={-(p.position[2] - p.travel[2])}
                          x2={p.position[0] + p.travel[0]}
                          y2={-(p.position[2] + p.travel[2])}
                          stroke="rgba(176, 138, 255, 0.7)"
                          strokeWidth="0.18"
                          strokeDasharray="0.5 0.4"
                        />
                      )}
                      <rect
                        x={left}
                        y={top}
                        width={w}
                        height={d}
                        rx="0.3"
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={selected ? 0.3 : 0.16}
                        strokeDasharray={p.type === 'collapsing' ? '0.6 0.4' : undefined}
                      />
                      {(guardrails === 'both' || guardrails === 'left') && (
                        <line
                          x1={left + 0.12}
                          y1={top + 0.15}
                          x2={left + 0.12}
                          y2={top + d - 0.15}
                          stroke="#39dfff"
                          strokeWidth="0.34"
                          data-testid={`workshop-rail-left-${p.id}`}
                        />
                      )}
                      {(guardrails === 'both' || guardrails === 'right') && (
                        <line
                          x1={left + w - 0.12}
                          y1={top + 0.15}
                          x2={left + w - 0.12}
                          y2={top + d - 0.15}
                          stroke="#39dfff"
                          strokeWidth="0.34"
                          data-testid={`workshop-rail-right-${p.id}`}
                        />
                      )}
                      <text
                        x={p.position[0]}
                        y={-p.position[2] + 0.4}
                        textAnchor="middle"
                        fontSize="1.15"
                        fill="rgba(218, 236, 255, 0.72)"
                        pointerEvents="none"
                      >
                        {p.type === 'ramp' ? '▲' : p.id}
                      </text>
                    </g>
                  );
                })}

                {/* 2. Interactive Pads */}
                {draft.pads.map((pad) => {
                  const selected = isSelected('pad', pad.id);
                  const cx = pad.position[0];
                  const cy = -pad.position[2];
                  if (pad.type === 'boost') {
                    return (
                      <g
                        key={pad.id}
                        className="sr-workshop-svg-item"
                        data-testid={`workshop-item-pad-${pad.id}`}
                        data-selected={selected ? 'true' : 'false'}
                        onPointerDown={(e) => handleStartDrag(e, { kind: 'pad', id: pad.id })}
                      >
                        <rect
                          x={cx - pad.size[0] / 2}
                          y={cy - pad.size[1] / 2}
                          width={pad.size[0]}
                          height={pad.size[1]}
                          rx="0.25"
                          fill="rgba(38, 242, 255, 0.34)"
                          stroke={selected ? '#ffd35a' : '#26f2ff'}
                          strokeWidth={selected ? 0.3 : 0.18}
                        />
                        <text
                          x={cx}
                          y={cy + 0.45}
                          textAnchor="middle"
                          fontSize="1.4"
                          fontWeight="700"
                          fill="#b9fbff"
                          pointerEvents="none"
                        >
                          »
                        </text>
                      </g>
                    );
                  }
                  return (
                    <g
                      key={pad.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-pad-${pad.id}`}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'pad', id: pad.id })}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={pad.radius}
                        fill="rgba(164, 118, 255, 0.36)"
                        stroke={selected ? '#ffd35a' : '#b48bff'}
                        strokeWidth={selected ? 0.3 : 0.2}
                      />
                      <text
                        x={cx}
                        y={cy + 0.45}
                        textAnchor="middle"
                        fontSize="1.35"
                        fontWeight="700"
                        fill="#e8d8ff"
                        pointerEvents="none"
                      >
                        ↑
                      </text>
                    </g>
                  );
                })}

                {/* 3. Checkpoints */}
                {draft.checkpoints.map((cp) => {
                  const selected = isSelected('checkpoint', cp.id);
                  const cx = cp.position[0];
                  const cy = -cp.position[2];
                  return (
                    <g
                      key={cp.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-checkpoint-${cp.id}`}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'checkpoint', id: cp.id })}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={Math.max(0.9, cp.radius * 0.72)}
                        fill="rgba(69, 230, 160, 0.2)"
                        stroke={selected ? '#ffd35a' : '#45e6a0'}
                        strokeWidth={selected ? 0.28 : 0.18}
                        strokeDasharray="0.45 0.25"
                      />
                      <text
                        x={cx}
                        y={cy + 0.35}
                        textAnchor="middle"
                        fontSize="0.95"
                        fontWeight="700"
                        fill="#9affd2"
                        pointerEvents="none"
                      >
                        CP
                      </text>
                    </g>
                  );
                })}

                {/* 4. Coins & Powerups */}
                {draft.coins.map((coin) => {
                  const selected = isSelected('coin', coin.id);
                  return (
                    <g
                      key={coin.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-coin-${coin.id}`}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'coin', id: coin.id })}
                    >
                      <circle
                        cx={coin.position[0]}
                        cy={-coin.position[2]}
                        r={Math.max(0.62, coin.radius * 1.25)}
                        fill="#ffd35a"
                        stroke={selected ? '#ffffff' : '#8a5d00'}
                        strokeWidth={selected ? 0.28 : 0.14}
                      />
                    </g>
                  );
                })}

                {draft.powerups.map((pwr) => {
                  const selected = isSelected('powerup', pwr.id);
                  const cx = pwr.position[0];
                  const cy = -pwr.position[2];
                  const color = pwr.type === 'magnet' ? '#ffbe3d' : '#6cf0ff';
                  return (
                    <g
                      key={pwr.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-powerup-${pwr.id}`}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'powerup', id: pwr.id })}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={0.85}
                        fill="rgba(10, 20, 44, 0.9)"
                        stroke={selected ? '#ffffff' : color}
                        strokeWidth={selected ? 0.3 : 0.22}
                      />
                      <text
                        x={cx}
                        y={cy + 0.35}
                        textAnchor="middle"
                        fontSize="0.95"
                        fontWeight="800"
                        fill={color}
                        pointerEvents="none"
                      >
                        {pwr.type === 'magnet' ? 'M' : 'SH'}
                      </text>
                    </g>
                  );
                })}

                {/* 5. Hazards / Obstacles */}
                {draft.obstacles.map((obs) => {
                  const selected = isSelected('obstacle', obs.id);
                  const cx = obs.position[0];
                  const cy = -obs.position[2];
                  if (obs.type === 'bumper') {
                    return (
                      <g
                        key={obs.id}
                        className="sr-workshop-svg-item"
                        data-testid={`workshop-item-obstacle-${obs.id}`}
                        data-selected={selected ? 'true' : 'false'}
                        onPointerDown={(e) => handleStartDrag(e, { kind: 'obstacle', id: obs.id })}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={obs.radius}
                          fill="rgba(255, 90, 156, 0.38)"
                          stroke={selected ? '#ffd35a' : '#ff5a9c'}
                          strokeWidth={selected ? 0.3 : 0.22}
                        />
                        <circle cx={cx} cy={cy} r={obs.radius * 0.4} fill="#ff89ba" />
                      </g>
                    );
                  }
                  if (obs.type === 'spinner') {
                    return (
                      <g
                        key={obs.id}
                        className="sr-workshop-svg-item"
                        data-testid={`workshop-item-obstacle-${obs.id}`}
                        data-selected={selected ? 'true' : 'false'}
                        onPointerDown={(e) => handleStartDrag(e, { kind: 'obstacle', id: obs.id })}
                      >
                        <line
                          x1={cx - obs.armLength / 2}
                          y1={cy}
                          x2={cx + obs.armLength / 2}
                          y2={cy}
                          stroke={selected ? '#ffd35a' : '#ff7849'}
                          strokeWidth="0.45"
                          strokeLinecap="round"
                        />
                        <circle cx={cx} cy={cy} r={0.55} fill="#ffd35a" />
                      </g>
                    );
                  }
                  return (
                    <g
                      key={obs.id}
                      className="sr-workshop-svg-item"
                      data-testid={`workshop-item-obstacle-${obs.id}`}
                      data-selected={selected ? 'true' : 'false'}
                      onPointerDown={(e) => handleStartDrag(e, { kind: 'obstacle', id: obs.id })}
                    >
                      <line
                        x1={cx - obs.width / 2}
                        y1={cy}
                        x2={cx + obs.width / 2}
                        y2={cy}
                        stroke={selected ? '#ffd35a' : '#ff3b6b'}
                        strokeWidth="0.34"
                        strokeDasharray="0.5 0.25"
                      />
                      <circle cx={cx - obs.width / 2} cy={cy} r={0.35} fill="#ff3b6b" />
                      <circle cx={cx + obs.width / 2} cy={cy} r={0.35} fill="#ff3b6b" />
                    </g>
                  );
                })}

                {/* 6. Spawn (S) & Goal (G) */}
                <g
                  className="sr-workshop-svg-item"
                  data-testid="workshop-item-spawn"
                  data-selected={isSelected('spawn') ? 'true' : 'false'}
                  onPointerDown={(e) => handleStartDrag(e, { kind: 'spawn' })}
                >
                  <circle
                    cx={draft.spawn[0]}
                    cy={-draft.spawn[2]}
                    r={1.15}
                    fill="rgba(69, 230, 160, 0.34)"
                    stroke={isSelected('spawn') ? '#ffffff' : '#45e6a0'}
                    strokeWidth={isSelected('spawn') ? 0.34 : 0.24}
                  />
                  <text
                    x={draft.spawn[0]}
                    y={-draft.spawn[2] + 0.45}
                    textAnchor="middle"
                    fontSize="1.35"
                    fontWeight="800"
                    fill="#d7ffec"
                    pointerEvents="none"
                  >
                    S
                  </text>
                </g>

                <g
                  className="sr-workshop-svg-item"
                  data-testid="workshop-item-goal"
                  data-selected={isSelected('goal') ? 'true' : 'false'}
                  onPointerDown={(e) => handleStartDrag(e, { kind: 'goal' })}
                >
                  <circle
                    cx={draft.goal.position[0]}
                    cy={-draft.goal.position[2]}
                    r={Math.max(1.5, draft.goal.radius * 0.85)}
                    fill="rgba(255, 211, 90, 0.24)"
                    stroke={isSelected('goal') ? '#ffffff' : '#ffd35a'}
                    strokeWidth={isSelected('goal') ? 0.36 : 0.26}
                  />
                  <text
                    x={draft.goal.position[0]}
                    y={-draft.goal.position[2] + 0.5}
                    textAnchor="middle"
                    fontSize="1.45"
                    fontWeight="800"
                    fill="#fff0bd"
                    pointerEvents="none"
                  >
                    G
                  </text>
                </g>
              </svg>
            </div>

            {/* Collapsible Share Code / JSON Drawer */}
            {shareOpen && (
              <div className="sr-workshop-share-panel" data-testid="workshop-share-panel">
                <div className="sr-workshop-field">
                  <label htmlFor="sr-workshop-share-output">{t.workshop.shareCodeLabel}</label>
                  <div className="sr-workshop-share-row">
                    <input
                      id="sr-workshop-share-output"
                      type="text"
                      readOnly
                      className="sr-input"
                      data-testid="workshop-share-output"
                      value={shareCode}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className="sr-workshop-tool-btn"
                      data-testid="workshop-copy-share-btn"
                      onClick={() => void handleCopyShareCode()}
                    >
                      {copiedCode ? t.workshop.copiedCodeBtn : t.workshop.copyCodeBtn}
                    </button>
                  </div>
                </div>

                <div className="sr-workshop-field">
                  <label htmlFor="sr-workshop-import-input">{t.workshop.importLabel}</label>
                  <textarea
                    id="sr-workshop-import-input"
                    className="sr-workshop-textarea"
                    data-testid="workshop-import-input"
                    placeholder={t.workshop.importPlaceholder}
                    value={importText}
                    onChange={(event) => {
                      setImportText(event.target.value);
                      if (importFeedback) {
                        setImportFeedback(null);
                      }
                    }}
                  />
                </div>

                <div className="sr-workshop-share-row">
                  <button
                    type="button"
                    className="sr-btn sr-btn-primary sr-btn-sm"
                    data-testid="workshop-import-btn"
                    onClick={handleImportCode}
                  >
                    {t.workshop.importBtn}
                  </button>
                  {importFeedback && (
                    <span
                      className={`sr-workshop-feedback ${
                        importFeedback.status === 'ok'
                          ? 'sr-workshop-feedback-ok'
                          : 'sr-workshop-feedback-err'
                      }`}
                      data-testid="workshop-import-feedback"
                      data-status={importFeedback.status}
                    >
                      {importFeedback.message}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Inspector */}
          <aside className="sr-workshop-pane" aria-label={t.workshop.inspectorTitle}>
            <div className="sr-workshop-pane-header">
              <span>{t.workshop.inspectorTitle}</span>
            </div>
            <div className="sr-workshop-pane-scroll">
              {selection && selectedPos && selectedTypeLabel ? (
                <>
                  <div className="sr-workshop-inspector-badge" data-testid="workshop-selected-type">
                    <span>{selectedTypeLabel}</span>
                    {'id' in selection && <span className="sr-tabular">{selection.id}</span>}
                  </div>

                  {/* X / Y / Z */}
                  <div className="sr-workshop-field-grid-3">
                    <div className="sr-workshop-field">
                      <label htmlFor="sr-ws-pos-x">{t.workshop.fieldPosX}</label>
                      <input
                        id="sr-ws-pos-x"
                        type="number"
                        step="1"
                        className="sr-input"
                        data-testid="workshop-inspector-x"
                        value={selectedPos[0]}
                        onChange={(e) => updateSelectedAxis(0, e.target.value)}
                      />
                    </div>
                    <div className="sr-workshop-field">
                      <label htmlFor="sr-ws-pos-y">{t.workshop.fieldPosY}</label>
                      <input
                        id="sr-ws-pos-y"
                        type="number"
                        step="0.5"
                        className="sr-input"
                        data-testid="workshop-inspector-y"
                        value={selectedPos[1]}
                        onChange={(e) => updateSelectedAxis(1, e.target.value)}
                      />
                    </div>
                    <div className="sr-workshop-field">
                      <label htmlFor="sr-ws-pos-z">{t.workshop.fieldPosZ}</label>
                      <input
                        id="sr-ws-pos-z"
                        type="number"
                        step="1"
                        className="sr-input"
                        data-testid="workshop-inspector-z"
                        value={selectedPos[2]}
                        onChange={(e) => updateSelectedAxis(2, e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Platform Size + Guardrails */}
                  {selectedPlatform && (
                    <>
                      <div className="sr-workshop-field-grid-3">
                        <div className="sr-workshop-field">
                          <label htmlFor="sr-ws-w">{t.workshop.fieldWidth}</label>
                          <input
                            id="sr-ws-w"
                            type="number"
                            min="1"
                            step="1"
                            className="sr-input"
                            data-testid="workshop-inspector-w"
                            value={selectedPlatform.size[0]}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              if (Number.isFinite(num) && num > 0) {
                                updateSelectedPlatform((p) => ({
                                  ...p,
                                  size: [num, p.size[1], p.size[2]],
                                }));
                              }
                            }}
                          />
                        </div>
                        <div className="sr-workshop-field">
                          <label htmlFor="sr-ws-h">{t.workshop.fieldHeight}</label>
                          <input
                            id="sr-ws-h"
                            type="number"
                            min="0.2"
                            step="0.5"
                            className="sr-input"
                            data-testid="workshop-inspector-h"
                            value={selectedPlatform.size[1]}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              if (Number.isFinite(num) && num > 0) {
                                updateSelectedPlatform((p) => ({
                                  ...p,
                                  size: [p.size[0], num, p.size[2]],
                                }));
                              }
                            }}
                          />
                        </div>
                        <div className="sr-workshop-field">
                          <label htmlFor="sr-ws-d">{t.workshop.fieldDepth}</label>
                          <input
                            id="sr-ws-d"
                            type="number"
                            min="1"
                            step="1"
                            className="sr-input"
                            data-testid="workshop-inspector-d"
                            value={selectedPlatform.size[2]}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              if (Number.isFinite(num) && num > 0) {
                                updateSelectedPlatform((p) => ({
                                  ...p,
                                  size: [p.size[0], p.size[1], num],
                                }));
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="sr-workshop-field">
                        <label>{t.workshop.fieldGuardrails}</label>
                        <div
                          className="sr-workshop-guardrail-grid"
                          role="group"
                          aria-label={t.workshop.fieldGuardrails}
                        >
                          {GUARDRAIL_SIDE_MODES.map((mode) => {
                            const active = (selectedPlatform.guardrails ?? 'none') === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                className={`sr-workshop-guardrail-btn ${
                                  active ? 'sr-workshop-guardrail-btn-active' : ''
                                }`}
                                data-testid={`workshop-guardrail-${mode}`}
                                aria-pressed={active}
                                onClick={() =>
                                  updateSelectedPlatform((p) => ({ ...p, guardrails: mode }))
                                }
                              >
                                {t.workshop.guardrailModes[mode]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Boost Pad inspector */}
                  {selectedPad?.type === 'boost' && (
                    <div className="sr-workshop-field-grid-3">
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-pad-w">{t.workshop.fieldWidth}</label>
                        <input
                          id="sr-ws-pad-w"
                          type="number"
                          min="1"
                          step="0.5"
                          className="sr-input"
                          data-testid="workshop-inspector-w"
                          value={selectedPad.size[0]}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                pads: prev.pads.map((pad) =>
                                  pad.id === selectedPad.id && pad.type === 'boost'
                                    ? { ...pad, size: [num, pad.size[1]] }
                                    : pad,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-pad-d">{t.workshop.fieldDepth}</label>
                        <input
                          id="sr-ws-pad-d"
                          type="number"
                          min="1"
                          step="0.5"
                          className="sr-input"
                          data-testid="workshop-inspector-d"
                          value={selectedPad.size[1]}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                pads: prev.pads.map((pad) =>
                                  pad.id === selectedPad.id && pad.type === 'boost'
                                    ? { ...pad, size: [pad.size[0], num] }
                                    : pad,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-pad-spd">{t.workshop.fieldBoostSpeed}</label>
                        <input
                          id="sr-ws-pad-spd"
                          type="number"
                          min="8"
                          max="20"
                          step="0.5"
                          className="sr-input"
                          value={selectedPad.boostSpeed}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num)) {
                              commitDraft((prev) => ({
                                ...prev,
                                pads: prev.pads.map((pad) =>
                                  pad.id === selectedPad.id && pad.type === 'boost'
                                    ? { ...pad, boostSpeed: num }
                                    : pad,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Jump Pad inspector */}
                  {selectedPad?.type === 'jump' && (
                    <div className="sr-workshop-field-grid-2">
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-jump-r">{t.workshop.fieldRadius}</label>
                        <input
                          id="sr-ws-jump-r"
                          type="number"
                          min="0.6"
                          max="2.5"
                          step="0.1"
                          className="sr-input"
                          data-testid="workshop-inspector-radius"
                          value={selectedPad.radius}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                pads: prev.pads.map((pad) =>
                                  pad.id === selectedPad.id && pad.type === 'jump'
                                    ? { ...pad, radius: num }
                                    : pad,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-jump-y">{t.workshop.fieldLaunchY}</label>
                        <input
                          id="sr-ws-jump-y"
                          type="number"
                          min="6"
                          max="16"
                          step="0.5"
                          className="sr-input"
                          value={selectedPad.launchVelocityY}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num)) {
                              commitDraft((prev) => ({
                                ...prev,
                                pads: prev.pads.map((pad) =>
                                  pad.id === selectedPad.id && pad.type === 'jump'
                                    ? { ...pad, launchVelocityY: num }
                                    : pad,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Radius editor for Coin / Checkpoint / Bumper / Goal */}
                  {(selectedCoin ||
                    selectedCheckpoint ||
                    selectedObstacle?.type === 'bumper' ||
                    selection.kind === 'goal') && (
                    <div className="sr-workshop-field">
                      <label htmlFor="sr-ws-radius">{t.workshop.fieldRadius}</label>
                      <input
                        id="sr-ws-radius"
                        type="number"
                        min="0.2"
                        step="0.1"
                        className="sr-input"
                        data-testid="workshop-inspector-radius"
                        value={
                          selectedCoin?.radius ??
                          selectedCheckpoint?.radius ??
                          (selectedObstacle?.type === 'bumper'
                            ? selectedObstacle.radius
                            : draft.goal.radius)
                        }
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          if (!Number.isFinite(num) || num <= 0) {
                            return;
                          }
                          if (selectedCoin) {
                            commitDraft((prev) => ({
                              ...prev,
                              coins: prev.coins.map((c) =>
                                c.id === selectedCoin.id ? { ...c, radius: num } : c,
                              ),
                            }));
                          } else if (selectedCheckpoint) {
                            commitDraft((prev) => ({
                              ...prev,
                              checkpoints: prev.checkpoints.map((c) =>
                                c.id === selectedCheckpoint.id ? { ...c, radius: num } : c,
                              ),
                            }));
                          } else if (selectedObstacle?.type === 'bumper') {
                            commitDraft((prev) => ({
                              ...prev,
                              obstacles: prev.obstacles.map((o) =>
                                o.id === selectedObstacle.id && o.type === 'bumper'
                                  ? { ...o, radius: num }
                                  : o,
                              ),
                            }));
                          } else if (selection.kind === 'goal') {
                            commitDraft((prev) => ({
                              ...prev,
                              goal: { ...prev.goal, radius: num },
                            }));
                          }
                        }}
                      />
                    </div>
                  )}

                  {/* Spinner / Laser specific editors */}
                  {selectedObstacle?.type === 'spinner' && (
                    <div className="sr-workshop-field-grid-2">
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-spin-len">{t.workshop.fieldArmLength}</label>
                        <input
                          id="sr-ws-spin-len"
                          type="number"
                          min="1"
                          step="0.5"
                          className="sr-input"
                          value={selectedObstacle.armLength}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                obstacles: prev.obstacles.map((o) =>
                                  o.id === selectedObstacle.id && o.type === 'spinner'
                                    ? { ...o, armLength: num }
                                    : o,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-spin-spd">{t.workshop.fieldAngularSpeed}</label>
                        <input
                          id="sr-ws-spin-spd"
                          type="number"
                          step="0.2"
                          className="sr-input"
                          value={selectedObstacle.angularSpeed}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num)) {
                              commitDraft((prev) => ({
                                ...prev,
                                obstacles: prev.obstacles.map((o) =>
                                  o.id === selectedObstacle.id && o.type === 'spinner'
                                    ? { ...o, angularSpeed: num }
                                    : o,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {selectedObstacle?.type === 'laser' && (
                    <div className="sr-workshop-field-grid-2">
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-laser-w">{t.workshop.fieldLaserWidth}</label>
                        <input
                          id="sr-ws-laser-w"
                          type="number"
                          min="1"
                          step="0.5"
                          className="sr-input"
                          value={selectedObstacle.width}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                obstacles: prev.obstacles.map((o) =>
                                  o.id === selectedObstacle.id && o.type === 'laser'
                                    ? { ...o, width: num }
                                    : o,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                      <div className="sr-workshop-field">
                        <label htmlFor="sr-ws-laser-h">{t.workshop.fieldHeight}</label>
                        <input
                          id="sr-ws-laser-h"
                          type="number"
                          min="0.5"
                          step="0.2"
                          className="sr-input"
                          value={selectedObstacle.height}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isFinite(num) && num > 0) {
                              commitDraft((prev) => ({
                                ...prev,
                                obstacles: prev.obstacles.map((o) =>
                                  o.id === selectedObstacle.id && o.type === 'laser'
                                    ? { ...o, height: num }
                                    : o,
                                ),
                              }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {canDeleteSelected && (
                    <button
                      type="button"
                      className="sr-btn sr-btn-danger-ghost sr-btn-sm"
                      data-testid="workshop-delete-item-btn"
                      onClick={handleDeleteSelected}
                    >
                      🗑 {t.workshop.deleteItemBtn}
                    </button>
                  )}
                </>
              ) : (
                <p className="sr-workshop-empty-note">{t.workshop.noSelectionHint}</p>
              )}

              {/* Global Level Settings */}
              <div>
                <h2 className="sr-workshop-palette-section-title">
                  {t.workshop.levelSettingsTitle}
                </h2>
                <div className="sr-workshop-field-grid-3">
                  <div className="sr-workshop-field">
                    <label htmlFor="sr-ws-par">{t.workshop.fieldParSeconds}</label>
                    <input
                      id="sr-ws-par"
                      type="number"
                      min="10"
                      step="5"
                      className="sr-input"
                      value={draft.parSeconds}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num) && num > 0) {
                          commitDraft((prev) => ({ ...prev, parSeconds: num }));
                        }
                      }}
                    />
                  </div>
                  <div className="sr-workshop-field">
                    <label htmlFor="sr-ws-grav">{t.workshop.fieldGravityY}</label>
                    <input
                      id="sr-ws-grav"
                      type="number"
                      step="1"
                      className="sr-input"
                      value={draft.gravity[1]}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          commitDraft((prev) => ({
                            ...prev,
                            gravity: [prev.gravity[0], num, prev.gravity[2]],
                          }));
                        }
                      }}
                    />
                  </div>
                  <div className="sr-workshop-field">
                    <label htmlFor="sr-ws-fally">{t.workshop.fieldFallY}</label>
                    <input
                      id="sr-ws-fally"
                      type="number"
                      step="1"
                      className="sr-input"
                      value={draft.fallY}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          commitDraft((prev) => ({ ...prev, fallY: num }));
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Live Zod Validation Error Box */}
              {validation.errors.length > 0 && (
                <div
                  className="sr-workshop-errors-box"
                  role="alert"
                  data-testid="workshop-validation-errors"
                >
                  <h3 className="sr-workshop-errors-title">{t.workshop.validationErrorsTitle}</h3>
                  <ul className="sr-workshop-errors-list">
                    {validation.errors.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </aside>
        </div>
      </motion.section>
    </div>
  );
}

export function LevelWorkshopModal({ open, ...rest }: LevelWorkshopModalProps) {
  if (!open) {
    return null;
  }

  return <LevelWorkshopModalContent {...rest} />;
}
