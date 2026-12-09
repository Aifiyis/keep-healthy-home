// Kept under its own key, away from the training log, so a key never ends up in an exported backup.
import type { Provider } from './providers';

const storageKey = (provider: Provider) => `hermes-workout:${provider}-key`;
const modelStorageKey = (provider: Provider) => `hermes-workout:${provider}-model`;
const localOpenAiUrlKey = 'hermes-workout:openai-local-url';
const relayUrlKey = 'hermes-workout:relay-url';

/** Last model chosen for a provider, remembered per provider in this browser. */
export function getProviderModel(provider: Provider): string | null {
  try {
    return localStorage.getItem(modelStorageKey(provider)) || null;
  } catch {
    return null;
  }
}

export function setProviderModel(provider: Provider, model: string) {
  try {
    const trimmed = model.trim();
    if (trimmed) localStorage.setItem(modelStorageKey(provider), trimmed);
    else localStorage.removeItem(modelStorageKey(provider));
  } catch {
    // Storage can be blocked; the choice just isn't remembered.
  }
}

/** Third-party relay API URL: browser-only, never synced or backed up. */
export function getRelayUrl() {
  try {
    return localStorage.getItem(relayUrlKey) ?? '';
  } catch {
    return '';
  }
}

export function setRelayUrl(url: string) {
  try {
    const trimmed = url.trim();
    if (trimmed) localStorage.setItem(relayUrlKey, trimmed);
    else localStorage.removeItem(relayUrlKey);
  } catch {
    // The entered URL still works for this request when storage is unavailable.
  }
}

export function clearRelaySettings() {
  setApiKey('relay', null);
  setRelayUrl('');
  setProviderModel('relay', '');
}

export function getLocalOpenAiUrl() {
  try {
    return localStorage.getItem(localOpenAiUrlKey) ?? '';
  } catch {
    return '';
  }
}

export function setLocalOpenAiUrl(url: string) {
  try {
    localStorage.setItem(localOpenAiUrlKey, url.trim());
  } catch {
    // The entered URL still works for this request when browser storage is unavailable.
  }
}

export function getApiKey(provider: Provider): string | null {
  try {
    return localStorage.getItem(storageKey(provider)) || null;
  } catch {
    return null;
  }
}

export function setApiKey(provider: Provider, key: string | null) {
  try {
    const trimmed = key?.trim();
    if (trimmed) localStorage.setItem(storageKey(provider), trimmed);
    else localStorage.removeItem(storageKey(provider));
  } catch {
    // Storage can be blocked (private windows, site data off); the key just isn't remembered.
  }
}
