import nextVitals from 'eslint-config-next/core-web-vitals'
import { globalIgnores } from 'eslint/config'

const config = [
  ...nextVitals,
  globalIgnores([
    '.context/**',
    '.next/**',
    'node_modules/**',
    'apps/desktop/out/**',
    'out/**',
    '.release-harness-build/**',
    '.release-harness-build-v2/**',
  ]),
]

export default config
