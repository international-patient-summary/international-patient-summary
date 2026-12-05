// Where the real-service run puts things (playwright.service.config.ts).
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const SERVICE_DIR = join(
	import.meta.dirname,
	'../../international-patient-summary-service-with-axum'
);
export const SERVICE_URL = 'http://localhost:1251';
export const VIEWER_URL = 'http://localhost:5199';
/** Where the run writes the throwaway database's access key. */
export const KEY_FILE = join(tmpdir(), 'ips-e2e-access-key');
