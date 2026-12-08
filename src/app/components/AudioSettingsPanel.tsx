import {
  BALL_SKIN_PRESETS,
  SKIN_UNLOCK_RULES,
  STYLE_VERSION,
  type AudioSettings,
  type Locale,
  type QualityPreset,
} from '@/game/contracts';

export interface SessionTelemetrySummary {
  landingCount: number;
  jumpCount: number;
  respawnCount: number;
}

export interface AudioSettingsPanelProps {
  open: boolean;
  audioSettings: AudioSettings;
  qualityPreset: QualityPreset;
  ballSkinId: string;
  unlockedSkinIds?: readonly string[];
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  hapticsSupported: boolean;
  locale: Locale;
  telemetry?: SessionTelemetrySummary;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  onSelectQuality: (preset: QualityPreset) => void;
  onSelectBallSkin: (skinId: string) => void;
  onToggleScreenShake: () => void;
  onToggleHaptics: () => void;
  onToggleLocale: () => void;
  onClose: () => void;
  onInteraction: () => void;
}

interface VolumeSliderRowProps {
  id: string;
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

const QUALITY_OPTIONS: ReadonlyArray<{ id: QualityPreset; label: string }> = [
  { id: 'low', label: '低画质' },
  { id: 'medium', label: '中画质' },
  { id: 'high', label: '高画质' },
];

const SKIN_UNLOCK_RULE_MAP = new Map(SKIN_UNLOCK_RULES.map((rule) => [rule.skinId, rule]));

function VolumeSliderRow({ id, label, value, disabled, onChange }: VolumeSliderRowProps) {
  const pct = Math.round(value * 100);
  return (
    <label className="sr-slider-row" htmlFor={id}>
      <span className="sr-slider-label">{label}</span>
      <input
        id={id}
        data-testid={`slider-${id}`}
        className="sr-slider-input"
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
      />
      <span className="sr-slider-value sr-tabular">{pct}%</span>
    </label>
  );
}

/**
 * 统一音画与个性化设置抽屉（6 款皮肤色卡、三档画质、四路音量、静音/语音/震屏/触屏/双语切换）
 */
export function AudioSettingsPanel({
  open,
  audioSettings,
  qualityPreset,
  ballSkinId,
  unlockedSkinIds,
  screenShakeEnabled,
  hapticsEnabled,
  hapticsSupported,
  locale,
  telemetry,
  onUpdateAudio,
  onSelectQuality,
  onSelectBallSkin,
  onToggleScreenShake,
  onToggleHaptics,
  onToggleLocale,
  onClose,
  onInteraction,
}: AudioSettingsPanelProps) {
  if (!open) {
    return null;
  }

  const unlockedSkinSet = unlockedSkinIds ? new Set(unlockedSkinIds) : null;

  return (
    <section
      className="sr-settings-panel"
      data-testid="audio-settings-panel"
      aria-label="音效与反馈设置"
    >
      <div className="sr-settings-header">
        <span className="sr-settings-title">音画与情绪设置</span>
        <button
          type="button"
          className="sr-toggle-btn"
          data-testid="close-settings-btn"
          onClick={() => {
            onInteraction();
            onClose();
          }}
        >
          收起
        </button>
      </div>

      <div className="sr-settings-section">
        <span className="sr-settings-subtitle">能量球皮肤（统一 GLB 实时切换）</span>
        <div className="sr-skin-grid">
          {BALL_SKIN_PRESETS.map((skin) => {
            const isLocked = unlockedSkinSet !== null && !unlockedSkinSet.has(skin.id);
            const unlockHint = SKIN_UNLOCK_RULE_MAP.get(skin.id)?.requirementText ?? '满足条件解锁';
            return (
              <button
                key={skin.id}
                type="button"
                className={`sr-skin-card ${ballSkinId === skin.id ? 'sr-skin-card-active' : ''} ${isLocked ? 'sr-skin-card-locked' : ''}`}
                data-testid={`skin-option-${skin.id}`}
                data-locked={isLocked ? 'true' : 'false'}
                aria-pressed={ballSkinId === skin.id}
                disabled={isLocked}
                title={isLocked ? unlockHint : skin.label}
                onClick={() => {
                  if (isLocked) {
                    return;
                  }
                  onInteraction();
                  onSelectBallSkin(skin.id);
                }}
              >
                <span
                  className="sr-skin-swatch"
                  style={{ backgroundColor: skin.energyHex }}
                  aria-hidden="true"
                />
                <span>{skin.label}</span>
                {isLocked && (
                  <svg
                    className="sr-skin-lock-icon"
                    viewBox="0 0 24 24"
                    width="11"
                    height="11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sr-settings-section">
        <span className="sr-settings-subtitle">画面品质预设</span>
        <div className="sr-quality-segmented">
          {QUALITY_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`sr-toggle-btn ${qualityPreset === opt.id ? 'sr-toggle-btn-active' : ''}`}
              aria-pressed={qualityPreset === opt.id}
              onClick={() => {
                onInteraction();
                onSelectQuality(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sr-settings-sliders">
        <VolumeSliderRow
          id="master"
          label="主音量"
          value={audioSettings.masterVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ masterVolume: v });
          }}
        />
        <VolumeSliderRow
          id="music"
          label="音乐"
          value={audioSettings.musicVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ musicVolume: v });
          }}
        />
        <VolumeSliderRow
          id="sfx"
          label="音效"
          value={audioSettings.sfxVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ sfxVolume: v });
          }}
        />
        <VolumeSliderRow
          id="voice"
          label="语音"
          value={audioSettings.voiceVolume}
          disabled={audioSettings.muted || !audioSettings.voiceEnabled}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ voiceVolume: v });
          }}
        />
      </div>

      <div className="sr-settings-toggles">
        <button
          type="button"
          className={`sr-toggle-btn ${audioSettings.muted ? 'sr-toggle-btn-active' : ''}`}
          data-testid="settings-mute-btn"
          aria-pressed={audioSettings.muted}
          onClick={() => {
            onInteraction();
            onUpdateAudio({ muted: !audioSettings.muted });
          }}
        >
          {audioSettings.muted ? '全局静音：已开启' : '全局静音：关闭'}
        </button>
        <button
          type="button"
          className={`sr-toggle-btn ${audioSettings.voiceEnabled ? 'sr-toggle-btn-active' : ''}`}
          data-testid="settings-voice-btn"
          aria-pressed={audioSettings.voiceEnabled}
          onClick={() => {
            onInteraction();
            onUpdateAudio({ voiceEnabled: !audioSettings.voiceEnabled });
          }}
        >
          {audioSettings.voiceEnabled ? '机器人语音：开' : '机器人语音：关'}
        </button>
        <button
          type="button"
          className={`sr-toggle-btn ${screenShakeEnabled ? 'sr-toggle-btn-active' : ''}`}
          data-testid="settings-shake-btn"
          aria-pressed={screenShakeEnabled}
          onClick={() => {
            onInteraction();
            onToggleScreenShake();
          }}
        >
          {screenShakeEnabled ? '镜头震动：开' : '镜头震动：关'}
        </button>
        <button
          type="button"
          className={`sr-toggle-btn ${hapticsEnabled ? 'sr-toggle-btn-active' : ''}`}
          data-testid="settings-haptics-btn"
          aria-pressed={hapticsEnabled}
          disabled={!hapticsSupported}
          title={hapticsSupported ? '开启或关闭触屏震动反馈' : '当前浏览器不支持触屏震动 API'}
          onClick={() => {
            onInteraction();
            onToggleHaptics();
          }}
        >
          {!hapticsSupported
            ? '触屏震动：不支持'
            : hapticsEnabled
              ? '触屏震动：开'
              : '触屏震动：关'}
        </button>
        <button
          type="button"
          className="sr-toggle-btn"
          data-testid="settings-locale-btn"
          onClick={() => {
            onInteraction();
            onToggleLocale();
          }}
        >
          提示语言：{locale === 'zh-CN' ? '中文' : 'EN'}
        </button>
      </div>

      {telemetry && (
        <div className="sr-settings-telemetry" data-testid="settings-telemetry-footer">
          <span className="sr-tabular">
            本局遥测：着陆 {telemetry.landingCount} · 跳跃 {telemetry.jumpCount} · 重生{' '}
            {telemetry.respawnCount}
          </span>
          <span className="sr-tabular">规范 v{STYLE_VERSION}</span>
        </div>
      )}
    </section>
  );
}
