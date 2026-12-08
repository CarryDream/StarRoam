import type { AudioSettings, Locale } from '@/game/contracts';

export interface AudioSettingsPanelProps {
  open: boolean;
  audioSettings: AudioSettings;
  screenShakeEnabled: boolean;
  hapticsEnabled: boolean;
  hapticsSupported: boolean;
  locale: Locale;
  onUpdateAudio: (partial: Partial<AudioSettings>) => void;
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
 * 音画与情绪反馈设置抽屉（四路音量、静音、语音开关、镜头震动、触屏震动、中英切换）
 */
export function AudioSettingsPanel({
  open,
  audioSettings,
  screenShakeEnabled,
  hapticsEnabled,
  hapticsSupported,
  locale,
  onUpdateAudio,
  onToggleScreenShake,
  onToggleHaptics,
  onToggleLocale,
  onClose,
  onInteraction,
}: AudioSettingsPanelProps) {
  if (!open) {
    return null;
  }

  return (
    <section
      className="sr-settings-panel"
      data-testid="audio-settings-panel"
      aria-label="音效与反馈设置"
    >
      <div className="sr-settings-header">
        <span className="sr-settings-title">音效与情绪反馈</span>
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
    </section>
  );
}
