import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ACHIEVEMENT_DEFINITIONS,
  BALL_SKIN_PRESETS,
  SKIN_UNLOCK_RULES,
  type AchievementUnlockRecord,
  type GrowthStatsSnapshot,
  type Locale,
} from '@/game/contracts';
import {
  getLocalizedAchievement,
  getLocalizedSkinLabel,
  getLocalizedSkinRequirement,
  getUiText,
} from '@/app/i18n/translations';

export interface GrowthModalProps {
  open: boolean;
  achievements: Record<string, AchievementUnlockRecord>;
  unlockedSkinIds: readonly string[];
  selectedSkinId: string;
  stats: GrowthStatsSnapshot;
  totalStars: number;
  reducedMotion: boolean;
  locale?: Locale;
  onSelectSkin: (skinId: string) => void;
  onResetSave?: () => void;
  onClose: () => void;
}

type GrowthTab = 'achievements' | 'skins';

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
  locale = 'zh-CN',
  onSelectSkin,
  onResetSave,
  onClose,
}: Omit<GrowthModalProps, 'open'>) {
  const [activeTab, setActiveTab] = useState<GrowthTab>('achievements');
  const [confirmingReset, setConfirmingReset] = useState(false);

  const t = getUiText(locale);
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
        aria-label={t.growth.ariaLabel}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        <header className="sr-level-modal-header">
          <div>
            <div className="sr-card-eyebrow sr-eyebrow-cyan">
              <span className="sr-status-dot sr-status-dot-safe" aria-hidden="true" />
              <span>{t.growth.eyebrow}</span>
            </div>
            <h1 className="sr-card-title sr-level-modal-title">{t.growth.title}</h1>
          </div>
          <div className="sr-level-modal-summary">
            <span className="sr-meta-chip sr-chip-reward sr-tabular" data-testid="growth-stars-summary">
              ★ {totalStars}
            </span>
            <span className="sr-meta-chip sr-tabular" data-testid="growth-achievement-summary">
              {t.growth.achievementSummary(unlockedAchievementCount, ACHIEVEMENT_DEFINITIONS.length)}
            </span>
            <span className="sr-meta-chip sr-tabular" data-testid="growth-skin-summary">
              {t.growth.skinSummary(unlockedSkinCount, BALL_SKIN_PRESETS.length)}
            </span>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              data-testid="close-growth-modal-btn"
              onClick={onClose}
            >
              {t.common.back}
            </button>
          </div>
        </header>

        <nav className="sr-growth-tabs" role="tablist" aria-label={t.growth.tabsAria}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'achievements'}
            className={`sr-growth-tab ${activeTab === 'achievements' ? 'sr-growth-tab-active' : ''}`}
            data-testid="growth-tab-achievements"
            onClick={() => setActiveTab('achievements')}
          >
            <span>{t.growth.tabAchievements(ACHIEVEMENT_DEFINITIONS.length)}</span>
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
            <span>{t.growth.tabSkins(BALL_SKIN_PRESETS.length)}</span>
            <span className="sr-growth-tab-count sr-tabular">
              {unlockedSkinCount}/{BALL_SKIN_PRESETS.length}
            </span>
          </button>
        </nav>

        {activeTab === 'achievements' ? (
          <div className="sr-growth-panel" role="tabpanel" aria-label={t.growth.achievementsPanelAria}>
            <dl className="sr-growth-stats-strip" aria-label={t.growth.statsAria}>
              <div className="sr-growth-stat-item">
                <dt>{t.growth.statCoins}</dt>
                <dd className="sr-tabular sr-value-warn" data-testid="growth-stat-coins">
                  {stats.totalCoinsCollected}
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>{t.growth.statClears}</dt>
                <dd className="sr-tabular sr-value-safe" data-testid="growth-stat-clears">
                  {stats.totalClears}
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>{t.growth.statCombo}</dt>
                <dd className="sr-tabular" data-testid="growth-stat-combo">
                  {stats.highestCombo}x
                </dd>
              </div>
              <div className="sr-growth-stat-item">
                <dt>{t.growth.statPortals}</dt>
                <dd className="sr-tabular" data-testid="growth-stat-portals">
                  {stats.portalsUsed}
                </dd>
              </div>
            </dl>

            <div className="sr-achievement-grid" role="list">
              {ACHIEVEMENT_DEFINITIONS.map((def) => {
                const unlockedRecord = achievements[def.id];
                const isUnlocked = Boolean(unlockedRecord);
                const localized = getLocalizedAchievement(def, locale);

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
                        <h2 className="sr-achievement-title">{localized.title}</h2>
                        {isUnlocked ? (
                          <span className="sr-achievement-badge sr-achievement-badge-unlocked">
                            <CheckBadgeIcon />
                            {t.growth.badgeUnlocked}
                          </span>
                        ) : (
                          <span className="sr-achievement-badge sr-achievement-badge-locked">
                            <LockIcon />
                            {t.growth.badgeLocked}
                          </span>
                        )}
                      </div>
                      <p className="sr-achievement-desc">{localized.description}</p>
                      <div className="sr-achievement-meta">
                        <span className="sr-level-tag">{t.growth.categories[def.category]}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="sr-growth-panel" role="tabpanel" aria-label={t.growth.skinsPanelAria}>
            <div className="sr-wardrobe-grid" role="list">
              {BALL_SKIN_PRESETS.map((skin) => {
                const rule = SKIN_RULE_BY_ID.get(skin.id);
                const localizedLabel = getLocalizedSkinLabel(skin.id, skin.label, locale);
                const requirementText = getLocalizedSkinRequirement(
                  skin.id,
                  rule?.requirementText ?? t.settings.skinLockedFallback,
                  locale,
                );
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
                          <h2 className="sr-wardrobe-name">{localizedLabel}</h2>
                          {isSelected ? (
                            <span className="sr-achievement-badge sr-achievement-badge-equipped">
                              {t.growth.badgeEquipped}
                            </span>
                          ) : isUnlocked ? (
                            <span className="sr-achievement-badge sr-achievement-badge-unlocked">
                              {t.growth.badgeSkinUnlocked}
                            </span>
                          ) : (
                            <span className="sr-achievement-badge sr-achievement-badge-locked">
                              <LockIcon />
                              {t.growth.badgeSkinPending}
                            </span>
                          )}
                        </div>
                        <p className="sr-wardrobe-hint">
                          {isUnlocked
                            ? t.growth.skinUnlockCondition(requirementText)
                            : t.growth.skinLockedHint}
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
                          {t.growth.badgeEquipped}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="sr-btn sr-btn-primary sr-btn-sm sr-wardrobe-action-btn"
                          data-testid={`wardrobe-skin-action-${skin.id}`}
                          aria-pressed="false"
                          onClick={() => onSelectSkin(skin.id)}
                        >
                          {t.growth.equipNow}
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
          <span className="sr-growth-footer-note">{t.growth.footerNote}</span>
          {onResetSave && (
            <div className="sr-growth-reset-group">
              {!confirmingReset ? (
                <button
                  type="button"
                  className="sr-btn sr-btn-danger-ghost sr-btn-sm"
                  data-testid="reset-save-btn"
                  onClick={() => setConfirmingReset(true)}
                >
                  {t.growth.resetSaveBtn}
                </button>
              ) : (
                <div className="sr-growth-reset-confirm" role="alert">
                  <span className="sr-growth-reset-warning">{t.growth.resetConfirmWarning}</span>
                  <button
                    type="button"
                    className="sr-btn sr-btn-secondary sr-btn-sm"
                    data-testid="cancel-reset-save-btn"
                    onClick={() => setConfirmingReset(false)}
                  >
                    {t.common.cancel}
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
                    {t.growth.resetConfirmBtn}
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
