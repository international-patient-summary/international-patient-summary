// Where the real-service run puts things (playwright.service.config.ts).
import { join } from 'node:path';

export const SERVICE_DIR = join(
	import.meta.dirname,
	'../../international-patient-summary-service-with-axum'
);
export const SERVICE_URL = 'http://localhost:1251';
export const VIEWER_URL = 'http://localhost:5199';
export const ISSUER = 'https://id.test/realms/ips';
