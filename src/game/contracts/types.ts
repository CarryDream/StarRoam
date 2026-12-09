export type Phase =
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'failed'
  | 'completed'
  | 'disposed';

export type Vec3 = [number, number, number];

export interface InputFrame {
  x: number;
  z: number;
  jumpPressed: boolean;
  dashPressed?: boolean;
}

export type QualityPreset = 'low' | 'medium' | 'high';

export type Locale = 'zh-CN' | 'en-US';

export type FailReason = 'fall' | 'hazard';
