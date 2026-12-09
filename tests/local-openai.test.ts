import { describe, expect, it } from 'vitest';
import { localOpenAiEndpoint } from '../src/lib/local-openai';

describe('local OpenAI API URLs', () => {
  it.each([
    ['http://localhost:8317', 'http://127.0.0.1:8317/v1/chat/completions'],
    ['http://127.0.0.1:8317/v1/', 'http://127.0.0.1:8317/v1/chat/completions'],
    [
      'http://127.0.0.1:8317/proxy/v1/chat/completions',
      'http://127.0.0.1:8317/proxy/v1/chat/completions',
    ],
    ['http://[::1]:8317/v1', 'http://[::1]:8317/v1/chat/completions'],
  ])('resolves %s to its Chat Completions route', (input, expected) => {
    expect(localOpenAiEndpoint(input)).toBe(expected);
  });

  it.each([
    'https://api.openai.com/v1',
    'http://localhost.example/v1',
    'http://192.168.1.10/v1',
    'http://127.0.0.1@example.com/v1',
    'http://user:key@127.0.0.1/v1',
    'http://127.0.0.1/v1?key=example',
    'file:///localhost/v1',
  ])('rejects %s as a proxy target', (input) => {
    expect(localOpenAiEndpoint(input)).toBeUndefined();
  });
});
