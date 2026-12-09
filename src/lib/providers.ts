export const PROVIDER_IDS = [
  'anthropic',
  'openai',
  'openai-local',
  'google',
  'deepseek',
  'qwen',
  'relay',
] as const;
export type Provider = (typeof PROVIDER_IDS)[number];

const OPENAI_MODELS = [
  'gpt-6.2-sol',
  'gpt-6.1-terra',
  'gpt-6-luna',
  'gpt-5.4-mini',
  'gpt-5.4-nano',
] as const;

export const PROVIDERS = {
  anthropic: {
    label: 'Anthropic · Claude',
    model: 'claude-sonnet-5-5',
    models: ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    photos: true,
    keys: 'https://console.anthropic.com/settings/keys',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-5.4-mini',
    models: OPENAI_MODELS,
    photos: true,
    keys: 'https://platform.openai.com/api-keys',
  },
  'openai-local': {
    label: 'OpenAI · Local proxy',
    model: 'gpt-5.4-mini',
    models: OPENAI_MODELS,
    photos: true,
    keys: '',
  },
  google: {
    label: 'Google · Gemini',
    model: 'gemini-3.5-flash-lite',
    models: [
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-pro-preview',
    ],
    photos: true,
    keys: 'https://aistudio.google.com/app/apikey',
  },
  deepseek: {
    label: 'DeepSeek',
    model: 'deepseek-flash',
    models: [
      'deepseek-v4-pro',
      'deepseek-v4-flash',
      'deepseek-flash',
      'deepseek-chat',
      'deepseek-reasoner',
    ],
    photos: false,
    keys: 'https://platform.deepseek.com/api_keys',
  },
  qwen: {
    label: 'Alibaba Cloud · Qwen (Beijing)',
    model: 'qwen-plus',
    models: ['qwen3.7-plus', 'qwen-max', 'qwen-plus', 'qwen3.6-flash', 'qwen-turbo'],
    photos: false,
    keys: 'https://bailian.console.aliyun.com/',
  },
  relay: {
    label: 'Third-party relay',
    // Relay model IDs are provider-specific and often differ from official
    // model names, so there is no default or dropdown: the user types the
    // exact model ID from their relay provider's documentation.
    model: '',
    models: [] as readonly string[],
    photos: true,
    keys: '',
  },
} satisfies Record<
  Provider,
  { label: string; model: string; models: readonly string[]; photos: boolean; keys: string }
>;

/** Common-model list for an official provider's dropdown (relay has none). */
export function providerModels(provider: Provider): readonly string[] {
  return PROVIDERS[provider].models;
}

/**
 * Initial model field value for a provider. A previously saved relay model
 * (including one chosen from the old aggregated dropdown) becomes the text
 * input's initial value; with nothing saved the relay field starts empty
 * rather than guessing an official model name the relay may not recognise.
 */
export function initialProviderModel(provider: Provider, saved: string | null): string {
  return saved ?? PROVIDERS[provider].model;
}

export const RELAY_MODEL_REQUIRED_ERROR =
  'Enter the model ID from your relay provider documentation.';

/** Validation error for a model ID before generating, or '' when usable. */
export function modelIdError(provider: Provider, model: string): string {
  const trimmed = model.trim();
  if (!trimmed)
    return provider === 'relay' ? RELAY_MODEL_REQUIRED_ERROR : 'Enter a valid model ID.';
  return trimmed.length > 160 ? 'Enter a valid model ID.' : '';
}

export const CUSTOM_MODEL = '__custom__';

/**
 * Dropdown value for a saved model: the model itself when it is a common
 * model for the provider, otherwise the custom option (the saved value is
 * kept in the custom text input).
 */
export function modelSelectValue(provider: Provider, model: string): string {
  return providerModels(provider).includes(model) ? model : CUSTOM_MODEL;
}
