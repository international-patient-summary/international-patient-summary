import { describe, expect, it } from 'vitest';
import { DEVELOPMENT_CONFIG, serviceConfig } from './config.ts';

describe('serviceConfig', () => {
	it('takes the service from the build', () => {
		expect(serviceConfig({ VITE_IPS_SERVICE_URL: ' http://localhost:1241 ' })).toEqual({
			serviceUrl: 'http://localhost:1241'
		});
	});

	it('falls back to the local service in development, and to none in production', () => {
		expect(serviceConfig({ DEV: true })).toEqual(DEVELOPMENT_CONFIG);
		expect(serviceConfig({ VITE_IPS_SERVICE_URL: ' ' })).toBeUndefined();
		expect(serviceConfig({})).toBeUndefined();
	});
});
