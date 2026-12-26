import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^_' }] } },
  { files: ['**/*.mjs'], languageOptions: { globals: globals.node } },
  { files: ['src/*.js'], languageOptions: { globals: globals.browser } },
];
