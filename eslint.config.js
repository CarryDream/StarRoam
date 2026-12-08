import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'coverage',
      'playwright-report',
      'test-results',
      'node_modules',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // 架构依赖方向约束：UI 与 Store 层禁止直接依赖 Babylon 引擎或底层实现
  {
    files: ['src/app/**/*.{ts,tsx}', 'src/store/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@babylonjs/*', '@babylonjs/**'],
              message: 'UI/Store 层禁止直接依赖 Babylon，请通过 GameSession 公共接口或适配层交互。',
            },
            {
              group: ['@/game/systems/*', '@/game/systems/**'],
              message: 'UI/Store 层禁止直接依赖内部玩法系统，请通过 GameSession 公共接口和事件通信。',
            },
            {
              group: ['@/game/entities/*', '@/game/entities/**'],
              message: 'UI/Store 层禁止直接依赖实体工厂。',
            },
          ],
        },
      ],
    },
  },
  // 契约层保持纯净：不得依赖 UI、引擎或第三方渲染/音频库
  {
    files: ['src/game/contracts/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', '@babylonjs/*', 'howler', '@/app/*', '@/store/*'],
              message: 'contracts 层必须保持框架与引擎无关。',
            },
          ],
        },
      ],
    },
  },
  // 玩法系统层仅依赖 contracts，禁止直接依赖 React、Store 或 Babylon
  {
    files: ['src/game/systems/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', '@babylonjs/*', '@/app/*', '@/store/*'],
              message: 'systems 层只能依赖 contracts 和注入的适配器，不得直接依赖 React/Store/Babylon。',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },
);
