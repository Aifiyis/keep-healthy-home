export const PROVIDER_IDS = [
  'anthropic',
  'openai',
  'openai-local',
  'google',
  'deepseek',
  'qwen',
] as const;
export type Provider = (typeof PROVIDER_IDS)[number];

export const PROVIDERS = {
  anthropic: {
    label: 'Anthropic · Claude',
    model: 'claude-sonnet-5-5',
    photos: true,
    keys: 'https://console.anthropic.com/settings/keys',
  },
  openai: {
    label: 'OpenAI',
    model: 'gpt-5.4-mini',
    photos: true,
    keys: 'https://platform.openai.com/api-keys',
  },
  'openai-local': {
    label: 'OpenAI · Local proxy',
    model: 'gpt-5.4-mini',
    photos: true,
    keys: '',
  },
  google: {
    label: 'Google · Gemini',
    model: 'gemini-3.5-flash-lite',
    photos: true,
    keys: 'https://aistudio.google.com/app/apikey',
  },
  deepseek: {
    label: 'DeepSeek',
    model: 'deepseek-flash',
    photos: false,
    keys: 'https://platform.deepseek.com/api_keys',
  },
  qwen: {
    label: 'Alibaba Cloud · Qwen (Beijing)',
    model: 'qwen-plus',
    photos: false,
    keys: 'https://bailian.console.aliyun.com/',
  },
} satisfies Record<Provider, { label: string; model: string; photos: boolean; keys: string }>;
