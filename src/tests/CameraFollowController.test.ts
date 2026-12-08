import { describe, expect, it } from 'vitest';
import { CameraFollowController } from '@/game/systems';

describe('CameraFollowController', () => {
  it('converges smoothly at consistent pace across different frame rates', () => {
    const runAtFps = (fps: number) => {
      const cam = new CameraFollowController();
      cam.snapTo([0, 0.45, 0]);
      const dt = 1 / fps;
      for (let i = 0; i < fps; i += 1) {
        cam.update([2, 0.45, 10], [0, 0, 7], dt);
      }
      return cam.getCurrentPose();
    };

    const pose30 = runAtFps(30);
    const pose60 = runAtFps(60);
    const pose120 = runAtFps(120);

    expect(Math.abs(pose30.position[2] - pose60.position[2])).toBeLessThan(0.05);
    expect(Math.abs(pose120.position[2] - pose60.position[2])).toBeLessThan(0.05);
  });

  it('pulls camera closer to avoid clipping through occluding geometry', () => {
    const cam = new CameraFollowController();
    // 模拟在球后方 4m 处存在遮挡墙体
    const pose = cam.snapTo([0, 1, 0], () => [0, 3, -4]);

    expect(pose.position[2]).toBeGreaterThan(-4);
    expect(pose.position[2]).toBeLessThan(-1.5);
  });

  it('applies shake offset only to rendered output without mutating tracked base pose', () => {
    const cam = new CameraFollowController();
    const basePose = cam.snapTo([0, 1, 0]);

    cam.setShakeOffset([0.2, -0.1, 0.05]);
    const shakenPose = cam.getCurrentPose();
    expect(shakenPose.position[0]).toBeCloseTo(basePose.position[0] + 0.2, 5);

    cam.setShakeOffset([0, 0, 0]);
    expect(cam.getCurrentPose().position).toEqual(basePose.position);
  });
});
