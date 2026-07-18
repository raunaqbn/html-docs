import nextVitals from 'eslint-config-next/core-web-vitals'
import { globalIgnores } from 'eslint/config'

export default [
  ...nextVitals,
  globalIgnores([
    '.next/**',
    'node_modules/**',
    'apps/desktop/out/**',
    'out/**',
    '.release-harness-build/**',
    '.release-harness-build-v2/**',
  ]),
]
