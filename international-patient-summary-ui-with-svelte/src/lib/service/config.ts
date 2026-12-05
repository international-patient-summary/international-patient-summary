// Where the person's own service is (spec §6.10, F-SIGN-4), fixed at build time:
// VITE_IPS_SERVICE_URL. The development server falls back to the service's local
// default (its README: :1241). A production build without it has no service, and
// says so.

export interface ServiceConfig {
	serviceUrl: string;
}

export interface ServiceEnv {
	VITE_IPS_SERVICE_URL?: string;
	DEV?: boolean;
}

export const DEVELOPMENT_CONFIG: ServiceConfig = { serviceUrl: 'http://localhost:1241' };

/** The configured service, or undefined when this build has none. */
export function serviceConfig(env: ServiceEnv = import.meta.env): ServiceConfig | undefined {
	const serviceUrl = env.VITE_IPS_SERVICE_URL?.trim();
	if (serviceUrl) return { serviceUrl };
	return env.DEV ? DEVELOPMENT_CONFIG : undefined;
}
