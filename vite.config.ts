import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  optimizeDeps: {
    // Havok WASM 必须排除预构建，防止开发态 .wasm 相对路径解析失败
    exclude: ['@babylonjs/havok'],
  },
  assetsInclude: ['**/*.wasm', '**/*.glb', '**/*.gltf'],
  build: {
    // 将重型第三方引擎与 UI 运行时拆分至独立长效缓存包，降低业务首屏更新体积
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler|zustand|zod)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-motion',
              test: /node_modules[\\/](motion|framer-motion)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-babylon-core',
              // 最高优先级收录首屏静态 @babylonjs/core 与 havok 依赖，避免懒加载分包反吸核心模块
              test: /node_modules[\\/]@babylonjs[\\/](core|havok)[\\/]/,
              tags: ['$initial'],
              priority: 28,
            },
            {
              name: 'vendor-babylon-loaders',
              test: /node_modules[\\/]@babylonjs[\\/]loaders[\\/]/,
              tags: ['$initial'],
              priority: 24,
            },
            {
              name: 'vendor-babylon-glsl',
              // WebGL 运行期按需加载的 GLSL 着色器（排除 OpenPBR），合并为单包减少网络碎片请求
              test: /node_modules[\\/]@babylonjs[\\/]core[\\/]Shaders[\\/](?!.*openpbr)/i,
              priority: 18,
            },
            {
              name: 'vendor-babylon-wgsl',
              // WebGPU WGSL 着色器在 WebGL 运行期永不请求，独立隔离
              test: /node_modules[\\/]@babylonjs[\\/]core[\\/]ShadersWGSL[\\/]/,
              priority: 16,
            },
            {
              name: 'vendor-babylon-openpbr',
              // OpenPBR 材质与适配层仅在显式使用 OpenPBR 时按需加载，独立隔离
              test: /node_modules[\\/]@babylonjs[\\/](core|loaders)[\\/].*openpbr/i,
              priority: 14,
            },
          ],
        },
      },
    },
  },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: false,
    // 自动化 E2E 运行时关闭 HMR，避免并发资产编辑导致浏览器测试中途整页重载
    hmr: process.env.STARROAM_DISABLE_HMR === '1' ? false : undefined,
  },
  preview: {
    host: 'localhost',
    port: 4173,
  },
});
