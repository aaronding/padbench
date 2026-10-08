// ESLint for the Worker's TypeScript, with the rules the website's own config starts from
// (web/eslint.config.js), and Prettier left to judge the formatting.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
  // Written by wrangler as it runs.
  { ignores: ['.wrangler/'] },
  js.configs.recommended,
  ts.configs.recommended,
  prettier,
  {
    rules: {
      // As in the website's: TypeScript already reports undefined names, and no-undef does not
      // understand its types.
      'no-undef': 'off'
    }
  }
);
