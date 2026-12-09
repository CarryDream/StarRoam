import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/app/styles/tokens.css';
import '@/app/styles/global.css';
import { App } from '@/app/App';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element "#root" not found in document.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    void navigator.serviceWorker.register(swUrl).catch(() => {
      // 静态离线缓存为渐进增强，注册失败不阻断游戏运行
    });
  });
}
