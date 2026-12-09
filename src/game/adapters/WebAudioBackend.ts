import type {
  AudioBackend,
  AudioPlayOptions,
  MusicThemeId,
  RobotMood,
  SoundEffectId,
} from '@/game/contracts';

interface WebkitAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

type ChordTuple = readonly [number, number, number, number];

interface MusicThemeProfile {
  readonly stepMs: number;
  readonly chords: ReadonlyArray<ChordTuple>;
}

// 四套主题原创星际和弦进行与织体配置
export const MUSIC_THEME_PROFILES: Readonly<Record<MusicThemeId, MusicThemeProfile>> = {
  // orbit: 温暖深空电子氛围（Am9 -> Fmaj7 -> Cmaj7 -> G6）
  orbit: {
    stepMs: 1250,
    chords: [
      [110.0, 164.81, 246.94, 329.63], // Am9
      [110.0, 164.81, 261.63, 392.0], // Am7
      [87.31, 130.81, 220.0, 329.63], // Fmaj7
      [87.31, 130.81, 261.63, 329.63], // Fmaj7 (upper)
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [130.81, 196.0, 293.66, 392.0], // Cadd9
      [98.0, 146.83, 246.94, 329.63], // G6
      [98.0, 146.83, 220.0, 293.66], // Gsus2
    ],
  },
  // hyperway: 动感合成波脉冲贝斯 + 五度琶音（Em9 -> Cmaj7 -> Gmaj7 -> D6）
  hyperway: {
    stepMs: 960,
    chords: [
      [82.41, 123.47, 185.0, 293.66], // Em9
      [82.41, 123.47, 196.0, 329.63], // Em7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [130.81, 196.0, 293.66, 392.0], // Cadd9
      [98.0, 146.83, 185.0, 246.94], // Gmaj7
      [98.0, 146.83, 246.94, 329.63], // G6
      [146.83, 220.0, 246.94, 369.99], // D6
      [146.83, 220.0, 293.66, 369.99], // Dadd9
    ],
  },
  // crystal: 晶莹冰晶钟琴/钢片琴泛音（F#m9 -> Dmaj7 -> Aadd9 -> E6）
  crystal: {
    stepMs: 1180,
    chords: [
      [92.5, 138.59, 207.65, 440.0], // F#m9
      [92.5, 138.59, 220.0, 554.37], // F#m7
      [146.83, 220.0, 277.18, 554.37], // Dmaj7
      [146.83, 220.0, 329.63, 739.99], // Dmaj9
      [110.0, 164.81, 246.94, 554.37], // Aadd9
      [110.0, 164.81, 277.18, 659.25], // Amaj7
      [82.41, 123.47, 207.65, 493.88], // E6
      [82.41, 123.47, 185.0, 415.3], // Eadd9
    ],
  },
  // zerog: 空灵慢速宽广深空和弦微光（Dm9 -> Bbmaj7 -> Fmaj9 -> C6sus4）
  zerog: {
    stepMs: 1480,
    chords: [
      [73.42, 110.0, 164.81, 349.23], // Dm9
      [73.42, 110.0, 261.63, 392.0], // Dm11
      [116.54, 174.61, 220.0, 349.23], // Bbmaj7
      [116.54, 174.61, 261.63, 392.0], // Bbadd9
      [87.31, 130.81, 196.0, 329.63], // Fmaj9
      [87.31, 130.81, 220.0, 349.23], // Fmaj7
      [130.81, 174.61, 220.0, 392.0], // C6sus4
      [130.81, 196.0, 293.66, 392.0], // Csus2
    ],
  },
};

/**
 * 原创 Web Audio API 合成音频后端（零外部音频 404 请求）：
 * - 严格按浏览器策略在首次用户交互后惰性创建/解锁 AudioContext
 * - 提供 master / music / sfx / voice 四路独立 GainNode 与语音压低节点（musicDuckGain）
 * - 切后台或销毁时立刻停止环境音乐定时器并挂起/关闭 AudioContext，杜绝后台耗电与持续播放
 */
export class WebAudioBackend implements AudioBackend {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private rollingOsc: OscillatorNode | null = null;
  private rollingFilter: BiquadFilterNode | null = null;
  private rollingGain: GainNode | null = null;

  private unlocked = false;
  private suspended = false;
  private musicPlaying = false;
  private musicDuckFactor = 1.0;
  private musicTheme: MusicThemeId = 'orbit';
  private musicIntensity = 0;
  private gains = { master: 0.8, music: 0.45, sfx: 0.85, voice: 0.8 };
  private musicTimerId: ReturnType<typeof setInterval> | null = null;
  private musicStepIndex = 0;
  private disposed = false;

  public unlock(): boolean {
    if (this.disposed) {
      return false;
    }
    if (!this.ctx) {
      const AudioCtor = this.resolveAudioContextCtor();
      if (!AudioCtor) {
        return false;
      }
      try {
        const ctx = new AudioCtor();
        const master = ctx.createGain();
        const music = ctx.createGain();
        const musicDuck = ctx.createGain();
        const sfx = ctx.createGain();
        const voice = ctx.createGain();

        music.connect(musicDuck);
        musicDuck.connect(master);
        sfx.connect(master);
        voice.connect(master);
        master.connect(ctx.destination);

        // 连续低频球体滚动能量共鸣（默认静音，随地面滚速平滑呼吸）
        const rollingOsc = ctx.createOscillator();
        const rollingFilter = ctx.createBiquadFilter();
        const rollingGain = ctx.createGain();
        rollingOsc.type = 'triangle';
        rollingOsc.frequency.setValueAtTime(84, ctx.currentTime);
        rollingFilter.type = 'lowpass';
        rollingFilter.frequency.setValueAtTime(210, ctx.currentTime);
        rollingGain.gain.setValueAtTime(0.0001, ctx.currentTime);
        rollingOsc.connect(rollingFilter);
        rollingFilter.connect(rollingGain);
        rollingGain.connect(sfx);
        rollingOsc.start();

        this.ctx = ctx;
        this.masterGain = master;
        this.musicGain = music;
        this.musicDuckGain = musicDuck;
        this.sfxGain = sfx;
        this.voiceGain = voice;
        this.rollingOsc = rollingOsc;
        this.rollingFilter = rollingFilter;
        this.rollingGain = rollingGain;
        this.applyGains();
      } catch {
        return false;
      }
    }

    this.unlocked = true;
    if (this.ctx && !this.suspended && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.syncMusicScheduler();
    return true;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public setSuspended(suspended: boolean): void {
    if (this.disposed || this.suspended === suspended) {
      return;
    }
    this.suspended = suspended;
    if (this.ctx) {
      if (suspended && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      } else if (!suspended && this.unlocked && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    }
    this.syncMusicScheduler();
  }

  public isSuspended(): boolean {
    return this.suspended;
  }

  public setChannelGains(gains: {
    master: number;
    music: number;
    sfx: number;
    voice: number;
  }): void {
    this.gains = { ...gains };
    this.applyGains();
    this.syncMusicScheduler();
  }

  public setMusicPlaying(playing: boolean): void {
    if (this.disposed) {
      return;
    }
    this.musicPlaying = playing;
    this.syncMusicScheduler();
  }

  public setMusicDuckFactor(factor: number): void {
    this.musicDuckFactor = Math.max(0.15, Math.min(1, factor));
    if (this.ctx && this.musicDuckGain) {
      const now = this.ctx.currentTime;
      this.musicDuckGain.gain.cancelScheduledValues(now);
      this.musicDuckGain.gain.setTargetAtTime(this.musicDuckFactor, now, 0.04);
    }
  }

  public setMusicTheme(theme: MusicThemeId): void {
    if (this.disposed || this.musicTheme === theme) {
      return;
    }
    this.musicTheme = theme;
    this.musicStepIndex = 0;
    if (this.musicTimerId !== null) {
      this.stopMusicTimer();
      this.syncMusicScheduler();
    }
  }

  public getMusicTheme(): MusicThemeId {
    return this.musicTheme;
  }

  public setMusicIntensity(intensity: number): void {
    if (this.disposed) {
      return;
    }
    if (!Number.isFinite(intensity)) {
      this.musicIntensity = 0;
      return;
    }
    this.musicIntensity = Math.max(0, Math.min(1, intensity));
  }

  public getMusicIntensity(): number {
    return this.musicIntensity;
  }

  public setRollingSpeed(speedRatio: number, grounded: boolean): void {
    if (!this.ctx || !this.rollingOsc || !this.rollingFilter || !this.rollingGain || this.disposed) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, speedRatio));
    const active = this.unlocked && !this.suspended && grounded && clamped > 0.08 && this.gains.master > 0.001 && this.gains.sfx > 0.001;
    const targetGain = active ? 0.008 + clamped * 0.052 : 0.0001;
    const targetHz = 82 + clamped * 76;
    const targetCutoff = 180 + clamped * 260;

    this.rollingGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.rollingOsc.frequency.setTargetAtTime(targetHz, now, 0.08);
    this.rollingFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
  }

  public playSynthSfx(id: SoundEffectId, options: AudioPlayOptions = {}): number {
    if (this.disposed || !this.unlocked || this.suspended || !this.ctx || !this.sfxGain) {
      return 0;
    }
    if (this.gains.master <= 0.001 || this.gains.sfx <= 0.001) {
      return 0;
    }

    const pitch = Math.max(0.5, Math.min(2.0, options.pitchRate ?? 1.0));
    const vol = Math.max(0.1, Math.min(1.2, options.volumeScale ?? 1.0));
    const t0 = this.ctx.currentTime;

    switch (id) {
      case 'coin': {
        this.scheduleTone(this.sfxGain, 'triangle', 880 * pitch, 1320 * pitch, t0, 0.11, 0.24 * vol);
        this.scheduleTone(this.sfxGain, 'sine', 1760 * pitch, 1760 * pitch, t0 + 0.02, 0.14, 0.12 * vol);
        return 170;
      }
      case 'jump': {
        this.scheduleTone(this.sfxGain, 'sine', 240 * pitch, 560 * pitch, t0, 0.14, 0.22 * vol);
        this.scheduleTone(this.sfxGain, 'triangle', 360 * pitch, 720 * pitch, t0, 0.1, 0.08 * vol);
        return 150;
      }
      case 'land': {
        this.scheduleTone(this.sfxGain, 'sine', 135, 54, t0, 0.11, 0.24 * vol);
        return 120;
      }
      case 'collision': {
        this.scheduleTone(this.sfxGain, 'sawtooth', 190, 82, t0, 0.14, 0.18 * vol, 650);
        this.scheduleTone(this.sfxGain, 'triangle', 320, 120, t0, 0.09, 0.12 * vol);
        return 160;
      }
      case 'fail': {
        this.scheduleTone(this.sfxGain, 'triangle', 420, 260, t0, 0.18, 0.22 * vol);
        this.scheduleTone(this.sfxGain, 'sine', 260, 140, t0 + 0.14, 0.26, 0.22 * vol);
        return 420;
      }
      case 'respawn': {
        this.scheduleTone(this.sfxGain, 'sine', 330, 440, t0, 0.11, 0.18 * vol);
        this.scheduleTone(this.sfxGain, 'sine', 494, 660, t0 + 0.08, 0.14, 0.18 * vol);
        this.scheduleTone(this.sfxGain, 'triangle', 660, 880, t0 + 0.16, 0.18, 0.16 * vol);
        return 350;
      }
      case 'checkpoint': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((hz, idx) => {
          this.scheduleTone(this.sfxGain!, 'triangle', hz, hz, t0 + idx * 0.06, 0.18, 0.18 * vol);
        });
        return 360;
      }
      case 'portal': {
        this.scheduleTone(this.sfxGain, 'sine', 320, 880, t0, 0.34, 0.2 * vol);
        this.scheduleTone(this.sfxGain, 'triangle', 480, 1320, t0 + 0.04, 0.32, 0.12 * vol);
        return 400;
      }
      case 'laser-warn': {
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          980 * pitch,
          1240 * pitch,
          t0,
          0.045,
          0.095 * vol,
          2200,
        );
        this.scheduleTone(
          this.sfxGain,
          'sine',
          1480 * pitch,
          1560 * pitch,
          t0 + 0.055,
          0.05,
          0.075 * vol,
        );
        return 130;
      }
      case 'boost': {
        this.scheduleTone(
          this.sfxGain,
          'sawtooth',
          210 * pitch,
          920 * pitch,
          t0,
          0.26,
          0.16 * vol,
          1650,
        );
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          440 * pitch,
          1420 * pitch,
          t0 + 0.02,
          0.24,
          0.15 * vol,
        );
        this.scheduleTone(
          this.sfxGain,
          'sine',
          880 * pitch,
          1760 * pitch,
          t0 + 0.06,
          0.2,
          0.09 * vol,
        );
        return 320;
      }
      case 'jump-pad': {
        this.scheduleTone(this.sfxGain, 'sine', 260 * pitch, 1080 * pitch, t0, 0.2, 0.24 * vol);
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          587.33 * pitch,
          1174.66 * pitch,
          t0 + 0.03,
          0.19,
          0.15 * vol,
        );
        this.scheduleTone(
          this.sfxGain,
          'sine',
          1567.98 * pitch,
          1760 * pitch,
          t0 + 0.06,
          0.14,
          0.08 * vol,
        );
        return 260;
      }
      case 'bumper': {
        this.scheduleTone(this.sfxGain, 'sine', 540 * pitch, 175 * pitch, t0, 0.11, 0.25 * vol);
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          1046.5 * pitch,
          1567.98 * pitch,
          t0 + 0.015,
          0.13,
          0.18 * vol,
        );
        this.scheduleTone(
          this.sfxGain,
          'sine',
          1318.51 * pitch,
          1975.53 * pitch,
          t0 + 0.045,
          0.12,
          0.11 * vol,
        );
        return 210;
      }
      case 'collapse-warn': {
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          720 * pitch,
          520 * pitch,
          t0,
          0.065,
          0.13 * vol,
          1500,
        );
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          610 * pitch,
          410 * pitch,
          t0 + 0.075,
          0.075,
          0.12 * vol,
          1350,
        );
        return 190;
      }
      case 'rail-graze': {
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          420 * pitch,
          680 * pitch,
          t0,
          0.085,
          0.11 * vol,
          1800,
        );
        return 110;
      }
      case 'dash': {
        this.scheduleTone(
          this.sfxGain,
          'sawtooth',
          240 * pitch,
          960 * pitch,
          t0,
          0.22,
          0.16 * vol,
          1850,
        );
        this.scheduleTone(
          this.sfxGain,
          'triangle',
          520 * pitch,
          1560 * pitch,
          t0 + 0.015,
          0.2,
          0.15 * vol,
        );
        this.scheduleTone(
          this.sfxGain,
          'sine',
          1180 * pitch,
          1760 * pitch,
          t0 + 0.045,
          0.16,
          0.09 * vol,
        );
        return 280;
      }
      case 'pickup-magnet': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((hz, idx) => {
          this.scheduleTone(
            this.sfxGain!,
            'triangle',
            hz * pitch,
            hz * 1.03 * pitch,
            t0 + idx * 0.045,
            0.16,
            0.16 * vol,
            2400,
          );
        });
        this.scheduleTone(this.sfxGain, 'sine', 1567.98 * pitch, 2093 * pitch, t0 + 0.1, 0.18, 0.09 * vol);
        return 320;
      }
      case 'pickup-shield': {
        this.scheduleTone(this.sfxGain, 'triangle', 329.63 * pitch, 659.25 * pitch, t0, 0.2, 0.17 * vol, 2100);
        this.scheduleTone(this.sfxGain, 'sine', 659.25 * pitch, 987.77 * pitch, t0 + 0.05, 0.22, 0.16 * vol);
        this.scheduleTone(this.sfxGain, 'sine', 987.77 * pitch, 1318.51 * pitch, t0 + 0.11, 0.2, 0.11 * vol);
        return 340;
      }
      case 'shield-break': {
        this.scheduleTone(this.sfxGain, 'sine', 165 * pitch, 68 * pitch, t0, 0.16, 0.24 * vol);
        this.scheduleTone(
          this.sfxGain,
          'sawtooth',
          880 * pitch,
          220 * pitch,
          t0,
          0.22,
          0.17 * vol,
          1750,
        );
        this.scheduleTone(this.sfxGain, 'triangle', 1760 * pitch, 880 * pitch, t0 + 0.02, 0.18, 0.13 * vol);
        this.scheduleTone(this.sfxGain, 'sine', 1480 * pitch, 620 * pitch, t0 + 0.06, 0.2, 0.1 * vol);
        return 310;
      }
      case 'button': {
        this.scheduleTone(this.sfxGain, 'sine', 740, 920, t0, 0.055, 0.15 * vol);
        return 70;
      }
      case 'combo-1': {
        this.scheduleChord(this.sfxGain, [523.25, 659.25], t0, 0.05, 0.18, 0.18 * vol);
        return 260;
      }
      case 'combo-2': {
        this.scheduleChord(this.sfxGain, [587.33, 739.99, 880.0], t0, 0.05, 0.2, 0.18 * vol);
        return 320;
      }
      case 'combo-3': {
        this.scheduleChord(this.sfxGain, [659.25, 830.61, 987.77, 1318.51], t0, 0.045, 0.22, 0.19 * vol);
        return 380;
      }
      case 'combo-4': {
        this.scheduleChord(this.sfxGain, [698.46, 880.0, 1046.5, 1396.91], t0, 0.045, 0.26, 0.2 * vol);
        return 440;
      }
      case 'combo-5': {
        this.scheduleChord(
          this.sfxGain,
          [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98],
          t0,
          0.042,
          0.32,
          0.2 * vol,
        );
        return 560;
      }
      case 'record': {
        this.scheduleChord(this.sfxGain, [783.99, 987.77, 1174.66, 1567.98], t0, 0.06, 0.28, 0.22 * vol);
        return 500;
      }
      case 'complete': {
        this.scheduleChord(
          this.sfxGain,
          [523.25, 659.25, 783.99, 1046.5, 1318.51],
          t0,
          0.075,
          0.42,
          0.22 * vol,
        );
        return 760;
      }
    }
  }

  public playVoiceChirp(mood: RobotMood, durationMs = 460): number {
    if (this.disposed || !this.unlocked || this.suspended || !this.ctx || !this.voiceGain) {
      return 0;
    }
    if (this.gains.master <= 0.001 || this.gains.voice <= 0.001) {
      return 0;
    }

    const t0 = this.ctx.currentTime;
    const patterns: Record<RobotMood, ReadonlyArray<readonly [number, number, number]>> = {
      happy: [
        [660, 880, 0.11],
        [880, 1046, 0.14],
      ],
      excited: [
        [784, 988, 0.09],
        [988, 1318, 0.11],
        [1318, 1568, 0.16],
      ],
      wink: [
        [880, 740, 0.09],
        [784, 1175, 0.14],
      ],
      surprised: [
        [620, 1180, 0.13],
        [1040, 1320, 0.12],
      ],
      encouraging: [
        [440, 523, 0.13],
        [523, 659, 0.18],
      ],
      sleepy: [
        [523, 440, 0.16],
        [440, 392, 0.18],
      ],
    };

    let offset = 0;
    for (const [startHz, endHz, dur] of patterns[mood]) {
      this.scheduleTone(this.voiceGain, 'sine', startHz, endHz, t0 + offset, dur, 0.17);
      offset += dur * 0.85;
    }
    return Math.max(durationMs, Math.round(offset * 1000) + 120);
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopMusicTimer();
    if (this.rollingOsc) {
      try {
        this.rollingOsc.stop();
      } catch {
        // 已停止忽略
      }
      this.rollingOsc = null;
      this.rollingFilter = null;
      this.rollingGain = null;
    }
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.musicDuckGain = null;
      this.sfxGain = null;
      this.voiceGain = null;
      void ctx.close().catch(() => {});
    }
  }

  private resolveAudioContextCtor(): typeof AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    const win = window as WebkitAudioWindow;
    return window.AudioContext ?? win.webkitAudioContext ?? null;
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.voiceGain) {
      return;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.gains.master, now, 0.015);
    this.musicGain.gain.setTargetAtTime(this.gains.music, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.gains.sfx, now, 0.015);
    this.voiceGain.gain.setTargetAtTime(this.gains.voice, now, 0.015);
    if (this.musicDuckGain) {
      this.musicDuckGain.gain.setTargetAtTime(this.musicDuckFactor, now, 0.03);
    }
  }

  private syncMusicScheduler(): void {
    const shouldPlay =
      !this.disposed &&
      this.unlocked &&
      !this.suspended &&
      this.musicPlaying &&
      this.gains.master > 0.001 &&
      this.gains.music > 0.001 &&
      this.ctx !== null;

    if (!shouldPlay) {
      this.stopMusicTimer();
      return;
    }

    if (this.musicTimerId !== null) {
      return;
    }

    const stepMs = MUSIC_THEME_PROFILES[this.musicTheme].stepMs;
    this.triggerAmbientPulse();
    this.musicTimerId = setInterval(() => {
      this.triggerAmbientPulse();
    }, stepMs);
  }

  private stopMusicTimer(): void {
    if (this.musicTimerId !== null) {
      clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  private triggerAmbientPulse(): void {
    if (!this.ctx || !this.musicGain || this.suspended || !this.musicPlaying || this.disposed) {
      return;
    }
    const profile = MUSIC_THEME_PROFILES[this.musicTheme];
    const chord = profile.chords[this.musicStepIndex % profile.chords.length] ?? profile.chords[0]!;
    const [rootHz, fifthHz, upperHz, shimmerHz] = chord;
    const stepIndex = this.musicStepIndex;
    this.musicStepIndex += 1;
    const t0 = this.ctx.currentTime;
    const stepSec = profile.stepMs / 1000;

    switch (this.musicTheme) {
      case 'orbit': {
        // 温暖低通深空和弦垫音 + 轻量星光分解音
        this.scheduleTone(this.musicGain, 'sine', rootHz, rootHz * 1.002, t0, 1.38, 0.11, 620);
        this.scheduleTone(this.musicGain, 'triangle', fifthHz, fifthHz, t0 + 0.06, 1.24, 0.05, 820);
        this.scheduleTone(this.musicGain, 'sine', upperHz, upperHz, t0 + 0.34, 0.82, 0.042, 1100);
        if (stepIndex % 2 === 0) {
          this.scheduleTone(this.musicGain, 'triangle', shimmerHz, shimmerHz, t0 + 0.68, 0.56, 0.028, 1400);
        }
        break;
      }
      case 'hyperway': {
        // 合成波律动脉冲贝斯（saw/triangle）+ 明亮五度分解琶音
        const pulseCount = 4;
        const pulseSpacing = stepSec / pulseCount;
        for (let i = 0; i < pulseCount; i += 1) {
          const pulseTime = t0 + i * pulseSpacing;
          const bassHz = i % 2 === 0 ? rootHz : rootHz * 1.004;
          this.scheduleTone(
            this.musicGain,
            'sawtooth',
            bassHz,
            bassHz,
            pulseTime,
            pulseSpacing * 0.72,
            i === 0 ? 0.088 : 0.068,
            520,
          );
        }
        this.scheduleTone(this.musicGain, 'triangle', fifthHz, fifthHz, t0 + 0.04, 0.34, 0.052, 1350);
        this.scheduleTone(this.musicGain, 'triangle', upperHz, upperHz, t0 + stepSec * 0.25, 0.3, 0.048, 1650);
        this.scheduleTone(this.musicGain, 'sine', shimmerHz, shimmerHz, t0 + stepSec * 0.5, 0.32, 0.046, 1950);
        this.scheduleTone(
          this.musicGain,
          'triangle',
          fifthHz * 2,
          fifthHz * 2,
          t0 + stepSec * 0.75,
          0.26,
          0.036,
          2100,
        );
        break;
      }
      case 'crystal': {
        // 冰晶钟琴 / 钢片琴高频泛音微光 + 通透轻柔基底
        this.scheduleTone(this.musicGain, 'sine', rootHz, rootHz, t0, 1.32, 0.085, 580);
        this.scheduleTone(this.musicGain, 'sine', fifthHz * 2, fifthHz * 2, t0 + 0.05, 0.62, 0.044, 2400);
        this.scheduleTone(this.musicGain, 'triangle', upperHz * 2, upperHz * 2, t0 + 0.28, 0.52, 0.036, 2800);
        this.scheduleTone(this.musicGain, 'sine', shimmerHz, shimmerHz * 1.003, t0 + 0.54, 0.68, 0.032, 3200);
        if (stepIndex % 2 === 0) {
          this.scheduleTone(
            this.musicGain,
            'sine',
            shimmerHz * 1.5,
            shimmerHz * 1.5,
            t0 + 0.82,
            0.44,
            0.022,
            3400,
          );
        }
        break;
      }
      case 'zerog': {
        // 失重星港宽广深空和弦微光（慢速长包络 + 轻微微失谐泛音）
        this.scheduleTone(this.musicGain, 'sine', rootHz, rootHz * 1.003, t0, 1.72, 0.105, 480);
        this.scheduleTone(this.musicGain, 'sine', fifthHz, fifthHz * 0.998, t0 + 0.14, 1.56, 0.058, 760);
        this.scheduleTone(this.musicGain, 'triangle', upperHz, upperHz * 1.004, t0 + 0.42, 1.24, 0.04, 1180);
        this.scheduleTone(this.musicGain, 'sine', shimmerHz, shimmerHz * 1.005, t0 + 0.82, 0.95, 0.028, 1650);
        break;
      }
    }

    // 动态能量层：连击 >= 5 或加速/冲刺激活（intensity >= 0.35）叠加柔和合成脉冲重音
    if (this.musicIntensity >= 0.35) {
      const accentStrength = Math.min(1, (this.musicIntensity - 0.35) / 0.65);
      const pulseGain = 0.026 + accentStrength * 0.034;
      const pulseCount = this.musicTheme === 'zerog' ? 2 : 4;
      const pulseGap = stepSec / pulseCount;
      for (let i = 0; i < pulseCount; i += 1) {
        const pt = t0 + i * pulseGap;
        const accentHz = i % 2 === 0 ? rootHz * 2 : fifthHz * 2;
        this.scheduleTone(
          this.musicGain,
          'triangle',
          accentHz,
          accentHz * 0.985,
          pt,
          Math.min(0.14, pulseGap * 0.42),
          pulseGain,
          1250 + accentStrength * 750,
        );
      }
    }
  }

  private scheduleChord(
    destination: AudioNode,
    freqs: readonly number[],
    startTime: number,
    stepSec: number,
    noteDurSec: number,
    peakGain: number,
  ): void {
    freqs.forEach((hz, idx) => {
      this.scheduleTone(destination, 'triangle', hz, hz, startTime + idx * stepSec, noteDurSec, peakGain);
    });
  }

  private scheduleTone(
    destination: AudioNode,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    startTime: number,
    durationSec: number,
    peakGain: number,
    lowpassHz?: number,
  ): void {
    if (!this.ctx) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, startHz), startTime);
    if (Math.abs(endHz - startHz) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), startTime + durationSec);
    }

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), startTime + Math.min(0.02, durationSec * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    if (lowpassHz !== undefined) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, startTime);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(destination);

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }
}
