import globals from 'globals';

// Catches what a split like this breaks: undefined names, assigning to imports, unused imports.
export default [
  { ignores: ['dist/**', 'dist-single/**', 'src/render/vendor/**', 'node_modules/**', 'legacy/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser, ...globals.node } },
    rules: {
      'no-undef': 'error',
      'no-import-assign': 'error',
      'no-const-assign': 'error',
      'no-redeclare': 'error',
      'no-unused-vars': ['warn', { vars: 'all', args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
    },
  },
];
