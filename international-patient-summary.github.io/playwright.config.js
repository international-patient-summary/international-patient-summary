import { defineConfig } from '@playwright/test';

// The built site, served as GitHub Pages serves it: plain files (run `pnpm run build` first).
export default defineConfig({
	testDir: 'e2e',
	forbidOnly: !!process.env.CI,
	webServer: {
		command: 'pnpm exec sirv build --port 4183',
		port: 4183,
		reuseExistingServer: !process.env.CI
	},
	use: { baseURL: 'http://localhost:4183', locale: 'en-GB' }
});
