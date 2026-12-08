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
              name: 'vendor-babylon-loaders',
              test: /node_modules[\\/]@babylonjs[\\/]loaders[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-babylon-core',
              test: /node_modules[\\/]@babylonjs[\\/](core|havok)[\\/]/,
              priority: 15,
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
