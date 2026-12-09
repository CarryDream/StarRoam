import {
  BALL_SKIN_PRESETS,
  CAMERA_PRESET_IDS,
  SKIN_UNLOCK_RULES,
  STYLE_VERSION,
  type AudioSettings,
  type CameraPresetId,
  type Locale,
  type QualityPreset,
  type TouchLayoutMode,
} from '@/game/contracts';
import {
  getLocalizedSkinLabel,
  getLocalizedSkinRequirement,
  getUiText,
} from '@/app/i18n/translations';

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
  guardrailAssist?: boolean;
  cameraPreset?: CameraPresetId;
  touchLayout?: TouchLayoutMode;
  touchSensitivity?: number;
  telemetry?: SessionTelemetrySummary;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
  onSelectQuality: (preset: QualityPreset) => void;
  onSelectBallSkin: (skinId: string) => void;
  onToggleGuardrailAssist?: () => void;
  onSelectCameraPreset?: (preset: CameraPresetId) => void;
  onSelectTouchLayout?: (layout: TouchLayoutMode) => void;
  onChangeTouchSensitivity?: (sensitivity: number) => void;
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

const QUALITY_IDS: readonly QualityPreset[] = ['low', 'medium', 'high'];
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
 * 统一音画与个性化设置抽屉（6 款皮肤色卡、三档画质、四路音量、触控布局与灵敏度、静音/语音/震屏/触屏/双语切换）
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
  guardrailAssist = false,
  cameraPreset = 'standard',
  touchLayout = 'right-jump',
  touchSensitivity = 1.0,
  telemetry,
  onUpdateAudio,
  onSelectQuality,
  onSelectBallSkin,
  onToggleGuardrailAssist,
  onSelectCameraPreset,
  onSelectTouchLayout,
  onChangeTouchSensitivity,
  onToggleScreenShake,
  onToggleHaptics,
  onToggleLocale,
  onClose,
  onInteraction,
}: AudioSettingsPanelProps) {
  if (!open) {
    return null;
  }

  const t = getUiText(locale);
  const unlockedSkinSet = unlockedSkinIds ? new Set(unlockedSkinIds) : null;
  const clampedSensitivity = Math.max(0.6, Math.min(1.6, Number(touchSensitivity.toFixed(2))));

  return (
    <section
      className="sr-settings-panel"
      data-testid="audio-settings-panel"
      aria-label={t.settings.ariaLabel}
    >
      <div className="sr-settings-header">
        <span className="sr-settings-title">{t.settings.title}</span>
        <button
          type="button"
          className="sr-toggle-btn"
          data-testid="close-settings-btn"
          onClick={() => {
            onInteraction();
            onClose();
          }}
        >
          {t.settings.closeBtn}
        </button>
      </div>

      <div className="sr-settings-section">
        <span className="sr-settings-subtitle">{t.settings.skinsSubtitle}</span>
        <div className="sr-skin-grid">
          {BALL_SKIN_PRESETS.map((skin) => {
            const isLocked = unlockedSkinSet !== null && !unlockedSkinSet.has(skin.id);
            const localizedLabel = getLocalizedSkinLabel(skin.id, skin.label, locale);
            const unlockHint = getLocalizedSkinRequirement(
              skin.id,
              SKIN_UNLOCK_RULE_MAP.get(skin.id)?.requirementText ?? t.settings.skinLockedFallback,
              locale,
            );
            return (
              <button
                key={skin.id}
                type="button"
                className={`sr-skin-card ${ballSkinId === skin.id ? 'sr-skin-card-active' : ''} ${isLocked ? 'sr-skin-card-locked' : ''}`}
                data-testid={`skin-option-${skin.id}`}
                data-locked={isLocked ? 'true' : 'false'}
                aria-pressed={ballSkinId === skin.id}
                disabled={isLocked}
                title={isLocked ? unlockHint : localizedLabel}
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
                <span>{localizedLabel}</span>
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
        <span className="sr-settings-subtitle">{t.settings.qualitySubtitle}</span>
        <div className="sr-quality-segmented">
          {QUALITY_IDS.map((presetId) => (
            <button
              key={presetId}
              type="button"
              className={`sr-toggle-btn ${qualityPreset === presetId ? 'sr-toggle-btn-active' : ''}`}
              aria-pressed={qualityPreset === presetId}
              onClick={() => {
                onInteraction();
                onSelectQuality(presetId);
              }}
            >
              {t.settings.qualityOptions[presetId]}
            </button>
          ))}
        </div>
      </div>

      <div className="sr-settings-section" data-testid="settings-camera-section">
        <span className="sr-settings-subtitle">{t.camera.settingsSubtitle}</span>
        <div className="sr-camera-segmented">
          {CAMERA_PRESET_IDS.map((presetId) => (
            <button
              key={presetId}
              type="button"
              className={`sr-toggle-btn ${cameraPreset === presetId ? 'sr-toggle-btn-active' : ''}`}
              data-testid={`camera-preset-${presetId}`}
              aria-pressed={cameraPreset === presetId}
              onClick={() => {
                onInteraction();
                onSelectCameraPreset?.(presetId);
              }}
            >
              {t.camera.presets[presetId]}
            </button>
          ))}
        </div>
      </div>

      <div className="sr-settings-section sr-assist-section">
        <span className="sr-settings-subtitle">{t.settings.guardrailSubtitle}</span>
        <button
          type="button"
          className={`sr-assist-card ${guardrailAssist ? 'sr-assist-card-active' : ''}`}
          data-testid="toggle-guardrail-assist-settings-btn"
          aria-pressed={guardrailAssist}
          onClick={() => {
            onInteraction();
            onToggleGuardrailAssist?.();
          }}
        >
          <div className="sr-assist-card-head">
            <span className="sr-assist-card-label">
              <svg
                className="sr-assist-icon"
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3 4 7v5c0 5 3.4 8.2 8 9 4.6-.8 8-4 8-9V7l-8-4Z" />
                <path d="M9 12h6" />
              </svg>
              <span>{t.settings.guardrailLabel}</span>
            </span>
            <span className={`sr-assist-pill ${guardrailAssist ? 'sr-assist-pill-on' : ''}`}>
              {guardrailAssist ? t.settings.guardrailStatusOn : t.settings.guardrailStatusOff}
            </span>
          </div>
          <p className="sr-assist-card-desc">{t.settings.guardrailDesc}</p>
        </button>
      </div>

      <div className="sr-settings-sliders">
        <VolumeSliderRow
          id="master"
          label={t.settings.sliderMaster}
          value={audioSettings.masterVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ masterVolume: v });
          }}
        />
        <VolumeSliderRow
          id="music"
          label={t.settings.sliderMusic}
          value={audioSettings.musicVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ musicVolume: v });
          }}
        />
        <VolumeSliderRow
          id="sfx"
          label={t.settings.sliderSfx}
          value={audioSettings.sfxVolume}
          disabled={audioSettings.muted}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ sfxVolume: v });
          }}
        />
        <VolumeSliderRow
          id="voice"
          label={t.settings.sliderVoice}
          value={audioSettings.voiceVolume}
          disabled={audioSettings.muted || !audioSettings.voiceEnabled}
          onChange={(v) => {
            onInteraction();
            onUpdateAudio({ voiceVolume: v });
          }}
        />
      </div>

      {(onSelectTouchLayout || onChangeTouchSensitivity) && (
        <div className="sr-settings-section" data-testid="settings-touch-section">
          <span className="sr-settings-subtitle">{t.settings.touchSubtitle}</span>
          {onSelectTouchLayout && (
            <div className="sr-touch-layout-segmented">
              <button
                type="button"
                className={`sr-toggle-btn ${touchLayout === 'right-jump' ? 'sr-toggle-btn-active' : ''}`}
                data-testid="touch-layout-right-btn"
                aria-pressed={touchLayout === 'right-jump'}
                onClick={() => {
                  onInteraction();
                  onSelectTouchLayout('right-jump');
                }}
              >
                {t.settings.touchLayoutRight}
              </button>
              <button
                type="button"
                className={`sr-toggle-btn ${touchLayout === 'left-jump' ? 'sr-toggle-btn-active' : ''}`}
                data-testid="touch-layout-left-btn"
                aria-pressed={touchLayout === 'left-jump'}
                onClick={() => {
                  onInteraction();
                  onSelectTouchLayout('left-jump');
                }}
              >
                {t.settings.touchLayoutLeft}
              </button>
            </div>
          )}
          {onChangeTouchSensitivity && (
            <label className="sr-slider-row sr-sensitivity-row" htmlFor="touch-sensitivity">
              <span className="sr-slider-label">{t.settings.touchSensitivityLabel}</span>
              <input
                id="touch-sensitivity"
                data-testid="slider-touch-sensitivity"
                className="sr-slider-input"
                type="range"
                min={60}
                max={160}
                step={5}
                value={Math.round(clampedSensitivity * 100)}
                onChange={(event) => {
                  onInteraction();
                  onChangeTouchSensitivity(Number(event.target.value) / 100);
                }}
              />
              <span className="sr-slider-value sr-tabular" data-testid="touch-sensitivity-value">
                {clampedSensitivity.toFixed(2)}x
              </span>
            </label>
          )}
        </div>
      )}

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
          {audioSettings.muted ? t.settings.mutedOn : t.settings.mutedOff}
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
          {audioSettings.voiceEnabled ? t.settings.voiceOn : t.settings.voiceOff}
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
          {screenShakeEnabled ? t.settings.shakeOn : t.settings.shakeOff}
        </button>
        <button
          type="button"
          className={`sr-toggle-btn ${hapticsEnabled ? 'sr-toggle-btn-active' : ''}`}
          data-testid="settings-haptics-btn"
          aria-pressed={hapticsEnabled}
          disabled={!hapticsSupported}
          title={
            hapticsSupported
              ? t.settings.hapticsTitleSupported
              : t.settings.hapticsTitleUnsupported
          }
          onClick={() => {
            onInteraction();
            onToggleHaptics();
          }}
        >
          {!hapticsSupported
            ? t.settings.hapticsUnsupported
            : hapticsEnabled
              ? t.settings.hapticsOn
              : t.settings.hapticsOff}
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
          {t.settings.localeBtn}
        </button>
      </div>

      {telemetry && (
        <div className="sr-settings-telemetry" data-testid="settings-telemetry-footer">
          <span className="sr-tabular">
            {t.settings.telemetrySummary(
              telemetry.landingCount,
              telemetry.jumpCount,
              telemetry.respawnCount,
            )}
          </span>
          <span className="sr-tabular">{t.settings.specVersion(STYLE_VERSION)}</span>
        </div>
      )}
    </section>
  );
}
