import { defineConfig } from 'vitest/config'
import deno from '@deno/vite-plugin'

export default defineConfig({
  plugins: [deno()],
  test: {
    // Includes the time a peer needs to start, see `GENESIS_CHECK_TIMEOUT` in `@iroha/test-peer`.
    testTimeout: 60_000,
    retry: 2,
  },
})
