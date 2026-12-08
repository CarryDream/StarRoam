import { parseLevelConfig, type LevelCatalogItem, type LevelConfig } from '@/game/contracts';
import orbit01Raw from './orbit-01.json';
import orbit02Raw from './orbit-02.json';
import orbit03Raw from './orbit-03.json';
import orbit04Raw from './orbit-04.json';
import orbit05Raw from './orbit-05.json';
import orbit06Raw from './orbit-06.json';
import orbit07Raw from './orbit-07.json';
import orbit08Raw from './orbit-08.json';

export const DEFAULT_LEVEL_ID = 'orbit-01' as const;

export const BUILTIN_LEVEL_CONFIGS: readonly unknown[] = [
  orbit01Raw,
  orbit02Raw,
  orbit03Raw,
  orbit04Raw,
  orbit05Raw,
  orbit06Raw,
  orbit07Raw,
  orbit08Raw,
];

export const BUILTIN_LEVEL_PARSED: readonly LevelConfig[] = BUILTIN_LEVEL_CONFIGS.map((raw) =>
  parseLevelConfig(raw),
);

export const BUILTIN_LEVEL_CATALOG: readonly LevelCatalogItem[] = BUILTIN_LEVEL_PARSED.map(
  (level, index) => {
    const mechanicSet = new Set<string>();
    if (Math.abs(level.gravity[1]) < 8.5) {
      mechanicSet.add('低重力');
    }
    let hasLowFriction = false;
    let hasGuardrails = false;
    for (const platform of level.platforms) {
      if (platform.type === 'ramp') {
        mechanicSet.add('斜坡');
      } else if (platform.type === 'moving') {
        if (Math.abs(platform.travel[1]) > 0.35) {
          mechanicSet.add('升降台');
        } else {
          mechanicSet.add('移动平台');
        }
      } else if (platform.type === 'collapsing') {
        mechanicSet.add('碎裂踏板');
      }
      if (platform.guardrails && platform.guardrails !== 'none') {
        hasGuardrails = true;
      }
      if (typeof platform.friction === 'number' && platform.friction <= 0.42) {
        hasLowFriction = true;
      }
    }
    if (hasLowFriction) {
      mechanicSet.add('冰面低阻');
    }
    if (hasGuardrails) {
      mechanicSet.add('能量护轨');
    }
    for (const pad of level.pads) {
      if (pad.type === 'boost') {
        mechanicSet.add('加速带');
      } else if (pad.type === 'jump') {
        mechanicSet.add('弹跳垫');
      }
    }
    for (const obstacle of level.obstacles) {
      if (obstacle.type === 'spinner') {
        mechanicSet.add('旋转扫杆');
      } else if (obstacle.type === 'laser') {
        mechanicSet.add('周期激光');
      } else if (obstacle.type === 'bumper') {
        mechanicSet.add('弹射柱');
      }
    }
    if (level.portals.length > 0) {
      mechanicSet.add('传送门');
    }
    if (mechanicSet.size === 0) {
      mechanicSet.add('基础跳跃');
    }
    return {
      id: level.id,
      order: level.order ?? index + 1,
      name: level.name ?? level.id,
      subtitle: level.subtitle ?? Array.from(mechanicSet).join(' · '),
      difficulty: level.difficulty ?? Math.min(5, index + 1),
      parSeconds: level.parSeconds,
      totalCoins: level.coins.length,
      mechanics: Array.from(mechanicSet),
    };
  },
);

export function getNextLevelId(currentLevelId: string): string | null {
  const idx = BUILTIN_LEVEL_CATALOG.findIndex((item) => item.id === currentLevelId);
  if (idx < 0 || idx + 1 >= BUILTIN_LEVEL_CATALOG.length) {
    return null;
  }
  return BUILTIN_LEVEL_CATALOG[idx + 1]!.id;
}
