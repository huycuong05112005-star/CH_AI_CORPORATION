import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/*.js',
      '**/*.mjs',
      '**/vite.config.ts',
      '**/vitest.config.ts',
      '**/playwright.config.ts',
      '**/drizzle.config.ts',
      '**/tests/**',
      '**/e2e/**',
      '**/playwright-report/**',
      '**/test-results/**'
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    plugins: {
      boundaries
    },
    settings: {
      'boundaries/elements': [
        { type: 'app-web', pattern: 'apps/web/**' },
        { type: 'app-server', pattern: 'apps/server/**' },
        { type: 'pkg-contracts', pattern: 'packages/contracts/**' },
        { type: 'pkg-config', pattern: 'packages/config/**' },
        { type: 'pkg-database', pattern: 'packages/database/**' },
        { type: 'pkg-ui', pattern: 'packages/ui/**' },
        { type: 'pkg-observability', pattern: 'packages/observability/**' }
      ]
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' }
      ],
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'app-web' } },
              allow: [
                { to: { element: { type: 'app-web' } } },
                { to: { element: { type: 'pkg-contracts' } } },
                { to: { element: { type: 'pkg-config' } } },
                { to: { element: { type: 'pkg-ui' } } }
              ]
            },
            {
              from: { element: { type: 'app-server' } },
              allow: [
                { to: { element: { type: 'app-server' } } },
                { to: { element: { type: 'pkg-contracts' } } },
                { to: { element: { type: 'pkg-config' } } },
                { to: { element: { type: 'pkg-database' } } },
                { to: { element: { type: 'pkg-observability' } } }
              ]
            },
            {
              from: { element: { type: 'pkg-contracts' } },
              allow: [{ to: { element: { type: 'pkg-contracts' } } }]
            },
            {
              from: { element: { type: 'pkg-config' } },
              allow: [{ to: { element: { type: 'pkg-config' } } }]
            },
            {
              from: { element: { type: 'pkg-database' } },
              allow: [
                { to: { element: { type: 'pkg-database' } } },
                { to: { element: { type: 'pkg-config' } } }
              ]
            },
            {
              from: { element: { type: 'pkg-ui' } },
              allow: [{ to: { element: { type: 'pkg-ui' } } }]
            },
            {
              from: { element: { type: 'pkg-observability' } },
              allow: [{ to: { element: { type: 'pkg-observability' } } }]
            }
          ]
        }
      ]
    }
  }
);
