import type {
  AudioBackend,
  AudioPlayOptions,
  RobotMood,
  SoundEffectId,
} from '@/game/contracts';

interface WebkitAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

// 四小节星际和弦进行：Am9 -> Fmaj7 -> Cmaj7 -> G6（温暖深空电子氛围）
const AMBIENT_CHORD_PROGRESSION: ReadonlyArray<readonly [number, number, number, number]> = [
  [110.0, 164.81, 246.94, 329.63], // Am9
  [110.0, 164.81, 261.63, 392.0],  // Am7
  [87.31, 130.81, 220.0, 329.63],  // Fmaj7
  [87.31, 130.81, 261.63, 329.63], // Fmaj7 (upper)
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [130.81, 196.0, 293.66, 392.0],  // Cadd9
  [98.0, 146.83, 246.94, 329.63],  // G6
  [98.0, 146.83, 220.0, 293.66],   // Gsus2
];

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

    this.triggerAmbientPulse();
    this.musicTimerId = setInterval(() => {
      this.triggerAmbientPulse();
    }, 1250);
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
    const chord =
      AMBIENT_CHORD_PROGRESSION[this.musicStepIndex % AMBIENT_CHORD_PROGRESSION.length] ??
      AMBIENT_CHORD_PROGRESSION[0]!;
    const [rootHz, fifthHz, upperHz, shimmerHz] = chord;
    this.musicStepIndex += 1;
    const t0 = this.ctx.currentTime;
    // 温暖低通深空和弦垫音 + 轻量星光分解音，层次更丰富且绝不刺耳
    this.scheduleTone(this.musicGain, 'sine', rootHz, rootHz * 1.002, t0, 1.38, 0.11, 620);
    this.scheduleTone(this.musicGain, 'triangle', fifthHz, fifthHz, t0 + 0.06, 1.24, 0.05, 820);
    this.scheduleTone(this.musicGain, 'sine', upperHz, upperHz, t0 + 0.34, 0.82, 0.042, 1100);
    if (this.musicStepIndex % 2 === 1) {
      this.scheduleTone(this.musicGain, 'triangle', shimmerHz, shimmerHz, t0 + 0.68, 0.56, 0.028, 1400);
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
