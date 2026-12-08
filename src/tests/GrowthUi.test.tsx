import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  DEFAULT_AUDIO_SETTINGS,
  SKIN_UNLOCK_RULES,
  type AchievementUnlockRecord,
  type GrowthStatsSnapshot,
  type ScoreHudSnapshot,
} from '@/game/contracts';
import { AchievementToast } from '@/app/components/AchievementToast';
import { AudioSettingsPanel } from '@/app/components/AudioSettingsPanel';
import { GameHud } from '@/app/components/GameHud';
import { GrowthModal } from '@/app/components/GrowthModal';
import { SaveNoticeBanner } from '@/app/components/SaveNoticeBanner';

const SAMPLE_STATS: GrowthStatsSnapshot = {
  totalCoinsCollected: 42,
  totalClears: 3,
  highestCombo: 7,
  portalsUsed: 2,
  zeroDeathClears: 1,
};

const SAMPLE_ACHIEVEMENTS: Record<string, AchievementUnlockRecord> = {
  'first-clear': { id: 'first-clear', unlockedAt: 1700000001000 },
  'coin-collector': { id: 'coin-collector', unlockedAt: 1700000002000 },
  'combo-master-5': { id: 'combo-master-5', unlockedAt: 1700000003000 },
};

const SAMPLE_SCORE_HUD: ScoreHudSnapshot = {
  score: 1200,
  lastGain: 100,
  combo: {
    count: 0,
    multiplier: 1,
    tier: 0,
    maxCount: 5,
    windowMs: 2000,
    remainingMs: 0,
    remainingRatio: 0,
  },
  settlement: null,
  failureSummary: null,
};

describe('P8 Growth, Achievements, Locked Skins & Save Notice UI', () => {
  it('renders GrowthModal with all 10 achievements, lifetime stats, tab switching, and 6 skins', () => {
    const onSelectSkin = vi.fn();
    const onClose = vi.fn();

    render(
      <GrowthModal
        open
        achievements={SAMPLE_ACHIEVEMENTS}
        unlockedSkinIds={['classic-blue', 'nebula-violet', 'energy-gold']}
        selectedSkinId="classic-blue"
        stats={SAMPLE_STATS}
        totalStars={8}
        reducedMotion
        onSelectSkin={onSelectSkin}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByTestId('growth-modal');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // 成就汇总与生涯统计条
    expect(screen.getByTestId('growth-achievement-summary')).toHaveTextContent('已达成 3 / 10');
    expect(screen.getByTestId('growth-skin-summary')).toHaveTextContent('已解锁 3 / 6');
    expect(screen.getByTestId('growth-stat-coins')).toHaveTextContent('42');
    expect(screen.getByTestId('growth-stat-clears')).toHaveTextContent('3');
    expect(screen.getByTestId('growth-stat-combo')).toHaveTextContent('7x');
    expect(screen.getByTestId('growth-stat-portals')).toHaveTextContent('2');

    // 全部 10 项成就均已渲染且状态准确
    for (const def of ACHIEVEMENT_DEFINITIONS) {
      const card = screen.getByTestId(`achievement-card-${def.id}`);
      const expectedUnlocked = Boolean(SAMPLE_ACHIEVEMENTS[def.id]);
      expect(card).toHaveAttribute('data-unlocked', expectedUnlocked ? 'true' : 'false');
      expect(card).toHaveTextContent(def.title);
      expect(card).toHaveTextContent(def.description);
      if (expectedUnlocked) {
        expect(card).toHaveTextContent('已达成');
      }
    }

    // 切换至能量球皮肤页签
    fireEvent.click(screen.getByTestId('growth-tab-skins'));
    expect(screen.getByTestId('growth-tab-skins')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('growth-tab-achievements')).toHaveAttribute('aria-selected', 'false');

    // 全部 6 款皮肤均已渲染，解锁与锁定状态清晰区分
    for (const skin of BALL_SKIN_PRESETS) {
      const card = screen.getByTestId(`wardrobe-skin-${skin.id}`);
      const isUnlocked = ['classic-blue', 'nebula-violet', 'energy-gold'].includes(skin.id);
      expect(card).toHaveAttribute('data-unlocked', isUnlocked ? 'true' : 'false');
      expect(card).toHaveTextContent(skin.label);

      const rule = SKIN_UNLOCK_RULES.find((item) => item.skinId === skin.id);
      if (rule) {
        expect(card).toHaveTextContent(rule.requirementText);
      }
    }

    // 当前装备按钮显示“当前装备”
    const equippedBtn = screen.getByTestId('wardrobe-skin-action-classic-blue');
    expect(equippedBtn).toHaveTextContent('当前装备');
    expect(equippedBtn).toBeDisabled();

    // 已解锁但未装备的皮肤点击触发 onSelectSkin
    const unlockedBtn = screen.getByTestId('wardrobe-skin-action-energy-gold');
    expect(unlockedBtn).toHaveTextContent('立即装备');
    expect(unlockedBtn).not.toBeDisabled();
    fireEvent.click(unlockedBtn);
    expect(onSelectSkin).toHaveBeenCalledTimes(1);
    expect(onSelectSkin).toHaveBeenCalledWith('energy-gold');

    // 锁定皮肤按钮禁用并包含完整解锁条件文案
    const lockedRule = SKIN_UNLOCK_RULES.find((item) => item.skinId === 'ice-white')!;
    const lockedBtn = screen.getByTestId('wardrobe-skin-action-ice-white');
    expect(lockedBtn).toBeDisabled();
    expect(lockedBtn).toHaveTextContent(lockedRule.requirementText);

    // 切回成就页签正常显示
    fireEvent.click(screen.getByTestId('growth-tab-achievements'));
    expect(screen.getByTestId('achievement-card-first-clear')).toBeInTheDocument();

    // 关闭按钮生效
    fireEvent.click(screen.getByTestId('close-growth-modal-btn'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('requires two-step confirmation before resetting local save in GrowthModal', () => {
    const onResetSave = vi.fn();
    render(
      <GrowthModal
        open
        achievements={SAMPLE_ACHIEVEMENTS}
        unlockedSkinIds={['classic-blue', 'nebula-violet']}
        selectedSkinId="classic-blue"
        stats={SAMPLE_STATS}
        totalStars={3}
        reducedMotion
        onSelectSkin={vi.fn()}
        onResetSave={onResetSave}
        onClose={vi.fn()}
      />,
    );

    // 第一步点击仅展开确认栏，不立即触发重置
    fireEvent.click(screen.getByTestId('reset-save-btn'));
    expect(onResetSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-reset-save-btn')).toHaveTextContent('确认重置存档');
    expect(screen.getByTestId('cancel-reset-save-btn')).toBeInTheDocument();

    // 点击取消后收起确认栏且不触发重置
    fireEvent.click(screen.getByTestId('cancel-reset-save-btn'));
    expect(onResetSave).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-reset-save-btn')).toBeNull();
    expect(screen.getByTestId('reset-save-btn')).toBeInTheDocument();

    // 再次点击后点击确认重置才真正触发 onResetSave
    fireEvent.click(screen.getByTestId('reset-save-btn'));
    fireEvent.click(screen.getByTestId('confirm-reset-save-btn'));
    expect(onResetSave).toHaveBeenCalledTimes(1);
  });

  it('does not render GrowthModal when closed', () => {
    render(
      <GrowthModal
        open={false}
        achievements={{}}
        unlockedSkinIds={['classic-blue']}
        selectedSkinId="classic-blue"
        stats={SAMPLE_STATS}
        totalStars={0}
        reducedMotion
        onSelectSkin={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('growth-modal')).toBeNull();
  });

  it('renders AchievementToast with unlocked title and description, and returns null when empty', () => {
    const onDismiss = vi.fn();
    const targetAchievement = ACHIEVEMENT_DEFINITIONS[0]!;

    const { rerender } = render(
      <AchievementToast achievement={null} reducedMotion onDismiss={onDismiss} />,
    );
    expect(screen.queryByTestId('achievement-toast')).toBeNull();

    rerender(
      <AchievementToast achievement={targetAchievement} reducedMotion onDismiss={onDismiss} />,
    );
    const toast = screen.getByTestId('achievement-toast');
    expect(toast).toHaveAttribute('data-achievement-id', targetAchievement.id);
    expect(toast).toHaveTextContent(`成就解锁 · ${targetAchievement.title}`);
    expect(toast).toHaveTextContent(targetAchievement.description);

    fireEvent.click(screen.getByTestId('dismiss-achievement-toast-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders double-coded SaveNoticeBanner and dismisses cleanly', () => {
    const onDismiss = vi.fn();

    const { rerender } = render(
      <SaveNoticeBanner notice={null} onDismiss={onDismiss} />,
    );
    expect(screen.queryByTestId('save-notice-banner')).toBeNull();

    rerender(
      <SaveNoticeBanner
        notice="检测到本地存档已损坏，已安全恢复为默认进度。"
        tone="warning"
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByTestId('save-notice-banner');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner).toHaveAttribute('data-tone', 'warning');
    expect(banner).toHaveTextContent('检测到本地存档已损坏，已安全恢复为默认进度。');
    expect(banner.querySelector('svg')).not.toBeNull();

    fireEvent.click(screen.getByTestId('dismiss-save-notice-btn'));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    rerender(
      <SaveNoticeBanner
        notice="本地存储空间已满，进度仅保存在当前会话中。"
        tone="info"
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByTestId('save-notice-banner')).toHaveAttribute('data-tone', 'info');
  });

  it('enforces locked skins in AudioSettingsPanel when unlockedSkinIds is provided and stays backward-compatible when omitted', () => {
    const onSelectBallSkin = vi.fn();

    const { rerender } = render(
      <AudioSettingsPanel
        open
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        qualityPreset="high"
        ballSkinId="classic-blue"
        unlockedSkinIds={['classic-blue', 'nebula-violet']}
        screenShakeEnabled
        hapticsEnabled={false}
        hapticsSupported={false}
        locale="zh-CN"
        onUpdateAudio={vi.fn()}
        onSelectQuality={vi.fn()}
        onSelectBallSkin={onSelectBallSkin}
        onToggleScreenShake={vi.fn()}
        onToggleHaptics={vi.fn()}
        onToggleLocale={vi.fn()}
        onClose={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );

    const lockedRule = SKIN_UNLOCK_RULES.find((item) => item.skinId === 'energy-gold')!;
    const lockedSkinBtn = screen.getByTestId('skin-option-energy-gold');
    expect(lockedSkinBtn).toBeDisabled();
    expect(lockedSkinBtn).toHaveClass('sr-skin-card-locked');
    expect(lockedSkinBtn).toHaveAttribute('title', lockedRule.requirementText);
    fireEvent.click(lockedSkinBtn);
    expect(onSelectBallSkin).not.toHaveBeenCalled();

    const unlockedSkinBtn = screen.getByTestId('skin-option-nebula-violet');
    expect(unlockedSkinBtn).not.toBeDisabled();
    fireEvent.click(unlockedSkinBtn);
    expect(onSelectBallSkin).toHaveBeenCalledWith('nebula-violet');

    // 未传入 unlockedSkinIds 时保持 100% 向后兼容：全部 6 款均可点击
    rerender(
      <AudioSettingsPanel
        open
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        qualityPreset="high"
        ballSkinId="classic-blue"
        screenShakeEnabled
        hapticsEnabled={false}
        hapticsSupported={false}
        locale="zh-CN"
        onUpdateAudio={vi.fn()}
        onSelectQuality={vi.fn()}
        onSelectBallSkin={onSelectBallSkin}
        onToggleScreenShake={vi.fn()}
        onToggleHaptics={vi.fn()}
        onToggleLocale={vi.fn()}
        onClose={vi.fn()}
        onInteraction={vi.fn()}
      />,
    );

    const panel = screen.getByTestId('audio-settings-panel');
    for (const skin of BALL_SKIN_PRESETS) {
      const btn = within(panel).getByTestId(`skin-option-${skin.id}`);
      expect(btn).not.toBeDisabled();
      expect(btn).not.toHaveClass('sr-skin-card-locked');
    }
    fireEvent.click(screen.getByTestId('skin-option-energy-gold'));
    expect(onSelectBallSkin).toHaveBeenCalledWith('energy-gold');
  });

  it('renders compact growth pill next to level select in GameHud when onOpenGrowth is supplied', () => {
    const onOpenGrowth = vi.fn();
    const onOpenLevelSelect = vi.fn();

    const { rerender } = render(
      <GameHud
        canvasMounted
        phase="playing"
        elapsedMs={15_000}
        levelProgress={null}
        scoreHud={SAMPLE_SCORE_HUD}
        scoreGainSeq={0}
        qualityPreset="high"
        ballSkinId="classic-blue"
        reducedMotion
        muted={false}
        settingsOpen={false}
        unlockedLevelCount={2}
        totalLevelCount={5}
        onOpenLevelSelect={onOpenLevelSelect}
        unlockedAchievementCount={4}
        totalAchievementCount={10}
        onOpenGrowth={onOpenGrowth}
        onCycleQuality={vi.fn()}
        onCycleBallSkin={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );

    const growthBtn = screen.getByTestId('open-growth-btn');
    expect(growthBtn).toHaveTextContent('成就 4/10');
    fireEvent.click(growthBtn);
    expect(onOpenGrowth).toHaveBeenCalledTimes(1);

    // 未传入 onOpenGrowth 时不渲染
    rerender(
      <GameHud
        canvasMounted
        phase="playing"
        elapsedMs={15_000}
        levelProgress={null}
        scoreHud={SAMPLE_SCORE_HUD}
        scoreGainSeq={0}
        qualityPreset="high"
        ballSkinId="classic-blue"
        reducedMotion
        muted={false}
        settingsOpen={false}
        onCycleQuality={vi.fn()}
        onCycleBallSkin={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('open-growth-btn')).toBeNull();
  });
});
