// The viewer against the real service (spec §6.10): `pnpm run test:e2e:service`.
// It builds and starts the service from the sibling folder against the database
// named by IPS_E2E_DB_URL, which must be a throwaway one (it replaces that
// database's access key), and runs the viewer's development server. Nothing is
// stood in for.
import { defineConfig } from '@playwright/test';
import { KEY_FILE, SERVICE_DIR, SERVICE_URL, VIEWER_URL } from './e2e-service/env.ts';

const database = process.env.IPS_E2E_DB_URL;
if (!database) throw new Error('Set IPS_E2E_DB_URL to a throwaway Postgres database.');

export default defineConfig({
	testDir: 'e2e-service',
	workers: 1,
	timeout: 90_000,
	expect: { timeout: 15_000 },
	webServer: [
		{
			command: `cargo run --quiet -- db migrate && (umask 077 && cargo run --quiet -- task key-new > '${KEY_FILE}') && cargo run --quiet -- start`,
			cwd: SERVICE_DIR,
			url: `${SERVICE_URL}/_health/ready`,
			env: {
				APP_ENV: 'test',
				DB_URL: database,
				BINDING: '127.0.0.1',
				PORT: new URL(SERVICE_URL).port,
				CORS_ALLOWED_ORIGINS: VIEWER_URL
			},
			// A first build of the service takes minutes.
			timeout: 900_000
		},
		{
			command: `pnpm run dev --port ${new URL(VIEWER_URL).port} --strictPort`,
			url: VIEWER_URL,
			env: { VITE_IPS_SERVICE_URL: SERVICE_URL },
			timeout: 180_000
		}
	],
	use: { baseURL: VIEWER_URL }
});
