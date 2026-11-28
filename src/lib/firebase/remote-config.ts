import { fetchAndActivate, getBoolean, getRemoteConfig, getString } from 'firebase/remote-config';
import { firebaseApp, isPlaceholderConfig, startAppCheck } from './app';

export interface CloudConfig { cloudModel: string; escalationEnabled: boolean }

/** Used offline, before the first fetch and when Remote Config fails; keep in sync with remoteconfig.template.json. */
export const CLOUD_CONFIG_DEFAULTS: CloudConfig = { cloudModel: 'gemini-3.5-flash-lite', escalationEnabled: true };

let loaded: Promise<CloudConfig> | undefined;

/** Fetches Remote Config once per page load; a failure falls back to {@link CLOUD_CONFIG_DEFAULTS}. */
export function getCloudConfig(): Promise<CloudConfig> {
  return (loaded ??= (async () => {
    if (isPlaceholderConfig) return CLOUD_CONFIG_DEFAULTS;
    startAppCheck();
    const rc = getRemoteConfig(firebaseApp);
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 0 : 5 * 60_000;
    rc.defaultConfig = { cloud_model: CLOUD_CONFIG_DEFAULTS.cloudModel, escalation_enabled: CLOUD_CONFIG_DEFAULTS.escalationEnabled };
    try {
      await fetchAndActivate(rc);
    } catch {
      return CLOUD_CONFIG_DEFAULTS;
    }
    return { cloudModel: getString(rc, 'cloud_model') || CLOUD_CONFIG_DEFAULTS.cloudModel, escalationEnabled: getBoolean(rc, 'escalation_enabled') };
  })());
}
