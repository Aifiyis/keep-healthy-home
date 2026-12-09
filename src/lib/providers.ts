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
    model: 'gpt-5.4-mini',
    // The relay dropdown groups every other provider's common models; see
    // RELAY_MODEL_GROUPS. This flat list is the union, for validation/tests.
    models: [] as readonly string[],
    photos: true,
    keys: '',
  },
} satisfies Record<
  Provider,
  { label: string; model: string; models: readonly string[]; photos: boolean; keys: string }
>;

/** Providers whose common models are offered in the third-party relay dropdown. */
export const RELAY_MODEL_GROUPS = (
  ['anthropic', 'openai', 'google', 'deepseek', 'qwen'] as const
).map((id) => ({ provider: id, label: PROVIDERS[id].label, models: PROVIDERS[id].models }));

export const RELAY_MODELS: readonly string[] = [
  ...new Set(RELAY_MODEL_GROUPS.flatMap((group) => group.models)),
];

/** Common-model list for a provider's dropdown (relay = union of the others). */
export function providerModels(provider: Provider): readonly string[] {
  return provider === 'relay' ? RELAY_MODELS : PROVIDERS[provider].models;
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
