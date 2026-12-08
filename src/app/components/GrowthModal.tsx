import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  SKIN_UNLOCK_RULES,
  type AchievementDefinition,
  type AchievementUnlockRecord,
  type GrowthStatsSnapshot,
} from '@/game/contracts';

export interface GrowthModalProps {
  open: boolean;
  achievements: Record<string, AchievementUnlockRecord>;
  unlockedSkinIds: readonly string[];
  selectedSkinId: string;
  stats: GrowthStatsSnapshot;
  totalStars: number;
  reducedMotion: boolean;
  onSelectSkin: (skinId: string) => void;
  onResetSave?: () => void;
  onClose: () => void;
}

type GrowthTab = 'achievements' | 'skins';

const CATEGORY_LABELS: Record<AchievementDefinition['category'], string> = {
  milestone: '里程碑',
  collection: '收集',
  skill: '技巧',
  campaign: '航图',
};

const SKIN_RULE_BY_ID = new Map(SKIN_UNLOCK_RULES.map((rule) => [rule.skinId, rule]));

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function CheckBadgeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function GrowthModalContent({
  achievements,
  unlockedSkinIds,
  selectedSkinId,
  stats,
  totalStars,
  reducedMotion,
  onSelectSkin,
  onResetSave,
  onClose,
}: Omit<GrowthModalProps, 'open'>) {
  const [activeTab, setActiveTab] = useState<GrowthTab>('achievements');
  const [confirmingReset, setConfirmingReset] = useState(false);

  const unlockedSkinSet = new Set(unlockedSkinIds);
  const unlockedAchievementCount = ACHIEVEMENT_DEFINITIONS.filter((def) =>
    Boolean(achievements[def.id]),
  ).length;
  const unlockedSkinCount = BALL_SKIN_PRESETS.filter((skin) =>
    unlockedSkinSet.has(skin.id),
  ).length;

  return (
    <div
      className="sr-modal-backdrop"
      data-testid="growth-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.section
        className="sr-level-modal sr-growth-modal"
        data-testid="growth-modal"
        role="dialog"
        aria-modal="true"
        aria-label="星际成长图鉴与能量球皮肤"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        <header className="sr-level-modal-header">
          <div>
            <div className="sr-card-eyebrow sr-eyebrow-cyan">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>ORBIT PROGRESSION · ARCHIVE &amp; WARDROBE</span>
            </div>
            <h1 className="sr-card-title sr-level-modal-title">成长档案 · 成就与皮肤</h1>
          </div>
          <div className="sr-level-modal-summary">
            <span className="sr-meta-chip sr-chip-reward sr-tabular" data-testid="growth-stars-summary">
              ★ {totalStars}
            </span>
            <span className="sr-meta-chip sr-tabular" data-testid="growth-achievement-summary">
              已达成 {unlockedAchievementCount} / {ACHIEVEMENT_DEFINITIONS.length}
            </span>
            <span className="sr-meta-chip sr-tabular" data-testid="growth-skin-summary">
              已解锁 {unlockedSkinCount} / {BALL_SKIN_PRESETS.length}
            </span>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="close-growth-modal-btn"
              onClick={onClose}
            >
              返回
            </button>
          </div>
        </header>

        <nav className="sr-growth-tabs" role="tablist" aria-label="成长档案分类">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'achievements'}
            className={`sr-growth-tab ${activeTab === 'achievements' ? 'sr-growth-tab-active' : ''}`}
            data-testid="growth-tab-achievements"
            onClick={() => setActiveTab('achievements')}
          >
            <span>成就图鉴（{ACHIEVEMENT_DEFINITIONS.length} 项）</span>
            <span className="sr-growth-tab-count sr-tabular">
              {unlockedAchievementCount}/{ACHIEVEMENT_DEFINITIONS.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'skins'}
            className={`sr-growth-tab ${activeTab === 'skins' ? 'sr-growth-tab-active' : ''}`}
            data-testid="growth-tab-skins"
            onClick={() => setActiveTab('skins')}
          >
            <span>能量球皮肤（{BALL_SKIN_PRESETS.length} 款）</span>
            <span className="sr-growth-tab-count sr-tabular">
              {unlockedSkinCount}/{BALL_SKIN_PRESETS.length}
            </span>
          </button>
        </nav>

        {activeTab === 'achievements' ? (
          <div className="sr-growth-panel" role="tabpanel" aria-label="成就图鉴">
            <dl className="sr-growth-stats-strip" aria-label="累计生涯统计">
              <div className="sr-growth-stat-item">
                <dt>总金币</dt>
                <dd className="sr-tabular sr-value-warn" data-testid="growth-stat-coins">
                  {stats.totalCoinsCollected}
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>总通关</dt>
                <dd className="sr-tabular sr-value-safe" data-testid="growth-stat-clears">
                  {stats.totalClears}
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>最高连击</dt>
                <dd className="sr-tabular" data-testid="growth-stat-combo">
                  {stats.highestCombo}x
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>传送次数</dt>
                <dd className="sr-tabular" data-testid="growth-stat-portals">
                  {stats.portalsUsed}
                </dd>
              </div>
            </dl>

            <div className="sr-achievement-grid" role="list">
              {ACHIEVEMENT_DEFINITIONS.map((def) => {
                const unlockedRecord = achievements[def.id];
                const isUnlocked = Boolean(unlockedRecord);

                return (
                  <article
                    key={def.id}
                    role="listitem"
                    data-testid={`achievement-card-${def.id}`}
                    data-unlocked={isUnlocked ? 'true' : 'false'}
                    className={`sr-achievement-card ${isUnlocked ? 'sr-achievement-card-unlocked' : 'sr-achievement-card-locked'}`}
                  >
                    <div className="sr-achievement-icon" aria-hidden="true">
                      {def.icon}
                    </div>
                    <div className="sr-achievement-body">
                      <div className="sr-achievement-head">
                        <h2 className="sr-achievement-title">{def.title}</h2>
                        {isUnlocked ? (
                          <span className="sr-achievement-badge sr-achievement-badge-unlocked">
                            <CheckBadgeIcon />
                            已达成
                          </span>
                        ) : (
                          <span className="sr-achievement-badge sr-achievement-badge-locked">
                            <LockIcon />
                            未解锁
                          </span>
                        )}
                      </div>
                      <p className="sr-achievement-desc">{def.description}</p>
                      <div className="sr-achievement-meta">
                        <span className="sr-level-tag">{CATEGORY_LABELS[def.category]}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="sr-growth-panel" role="tabpanel" aria-label="能量球皮肤">
            <div className="sr-wardrobe-grid" role="list">
              {BALL_SKIN_PRESETS.map((skin) => {
                const rule = SKIN_RULE_BY_ID.get(skin.id);
                const requirementText = rule?.requirementText ?? '默认解锁';
                const isUnlocked = unlockedSkinSet.has(skin.id);
                const isSelected = selectedSkinId === skin.id;

                return (
                  <article
                    key={skin.id}
                    role="listitem"
                    data-testid={`wardrobe-skin-${skin.id}`}
                    data-unlocked={isUnlocked ? 'true' : 'false'}
                    data-selected={isSelected ? 'true' : 'false'}
                    className={`sr-wardrobe-card ${isSelected ? 'sr-wardrobe-card-active' : ''} ${!isUnlocked ? 'sr-skin-card-locked sr-wardrobe-card-locked' : ''}`}
                  >
                    <div className="sr-wardrobe-top">
                      <span
                        className="sr-wardrobe-orb"
                        style={{
                          background: `radial-gradient(circle at 32% 30%, ${skin.glassTintHex} 0%, ${skin.energyHex} 52%, ${skin.armorTintHex} 100%)`,
                          borderColor: skin.energyHex,
                          boxShadow: isUnlocked ? `0 0 14px ${skin.energyHex}55` : 'none',
                        }}
                        aria-hidden="true"
                      />
                      <div className="sr-wardrobe-heading">
                        <div className="sr-wardrobe-title-row">
                          <h2 className="sr-wardrobe-name">{skin.label}</h2>
                          {isSelected ? (
                            <span className="sr-achievement-badge sr-achievement-badge-equipped">
                              当前装备
                            </span>
                          ) : isUnlocked ? (
                            <span className="sr-achievement-badge sr-achievement-badge-unlocked">
                              已解锁
                            </span>
                          ) : (
                            <span className="sr-achievement-badge sr-achievement-badge-locked">
                              <LockIcon />
                              待解锁
                            </span>
                          )}
                        </div>
                        <p className="sr-wardrobe-hint">
                          {isUnlocked ? `解锁条件：${requirementText}` : '达成下方解锁条件即可装备'}
                        </p>
                      </div>
                    </div>

                    <div className="sr-wardrobe-footer">
                      {!isUnlocked ? (
                        <button
                          type="button"
                          className="sr-btn sr-btn-secondary sr-btn-sm sr-level-lock-btn sr-wardrobe-action-btn"
                          data-testid={`wardrobe-skin-action-${skin.id}`}
                          disabled
                          title={requirementText}
                        >
                          <LockIcon />
                          <span>{requirementText}</span>
                        </button>
                      ) : isSelected ? (
                        <button
                          type="button"
                          className="sr-btn sr-btn-secondary sr-btn-sm sr-wardrobe-action-btn"
                          data-testid={`wardrobe-skin-action-${skin.id}`}
                          aria-pressed="true"
                          disabled
                        >
                          当前装备
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="sr-btn sr-btn-primary sr-btn-sm sr-wardrobe-action-btn"
                          data-testid={`wardrobe-skin-action-${skin.id}`}
                          aria-pressed="false"
                          onClick={() => onSelectSkin(skin.id)}
                        >
                          立即装备
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        <footer className="sr-growth-footer">
          <span className="sr-growth-footer-note">
            关卡进度、成就记录与皮肤解锁均自动保存在本地浏览器
          </span>
          {onResetSave && (
            <div className="sr-growth-reset-group">
              {!confirmingReset ? (
                <button
                  type="button"
                  className="sr-btn sr-btn-danger-ghost sr-btn-sm"
                  data-testid="reset-save-btn"
                  onClick={() => setConfirmingReset(true)}
                >
                  重置本地存档
                </button>
              ) : (
                <div className="sr-growth-reset-confirm" role="alert">
                  <span className="sr-growth-reset-warning">确定清空全部进度与成就？</span>
                  <button
                    type="button"
                    className="sr-btn sr-btn-secondary sr-btn-sm"
                    data-testid="cancel-reset-save-btn"
                    onClick={() => setConfirmingReset(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="sr-btn sr-btn-danger sr-btn-sm"
                    data-testid="confirm-reset-save-btn"
                    onClick={() => {
                      setConfirmingReset(false);
                      onResetSave();
                    }}
                  >
                    确认重置存档
                  </button>
                </div>
              )}
            </div>
          )}
        </footer>
      </motion.section>
    </div>
  );
}

export function GrowthModal({ open, ...rest }: GrowthModalProps) {
  if (!open) {
    return null;
  }

  return <GrowthModalContent {...rest} />;
}
