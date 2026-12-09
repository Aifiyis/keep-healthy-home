// Kept under its own key, away from the training log, so a key never ends up in an exported backup.
import type { Provider } from './providers';

const storageKey = (provider: Provider) => `hermes-workout:${provider}-key`;
const localOpenAiUrlKey = 'hermes-workout:openai-local-url';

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
