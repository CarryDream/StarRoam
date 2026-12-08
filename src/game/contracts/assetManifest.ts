import type { Vec3 } from './types';

export type AssetType =
  | 'mesh'
  | 'material'
  | 'texture'
  | 'audio'
  | 'vfx'
  | 'skybox';

export type AssetStatus = 'draft' | 'reviewed' | 'approved';

export type CollisionProfile =
  | 'none'
  | 'sphere'
  | 'box'
  | 'cylinder'
  | 'convex-proxy'
  | 'trigger-sphere'
  | 'trigger-box';

export interface AssetGenerationMetadata {
  model: string | null;
  version: string | null;
  prompt: string | null;
  reference: string | null;
  seed: number | null;
}

export interface AssetManifestEntry {
  id: string;
  type: AssetType;
  uri: string;
  version: string;
  styleVersion: string;
  theme: string;
  dimensions: Vec3;
  pivot: Vec3;
  collisionProfile: CollisionProfile;
  license: string;
  source: string;
  generation: AssetGenerationMetadata;
  status: AssetStatus;
  checksum: string | null;
  triangleBudget?: number;
  triangles?: number;
  blendSource?: string;
  notes?: string;
}

export interface AssetManifest {
  manifestVersion: string;
  styleVersion: string;
  masterReference: string;
  updatedAt: string;
  assets: AssetManifestEntry[];
}
