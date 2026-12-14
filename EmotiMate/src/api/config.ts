/** 配置管理 API。 */
import { request } from './client';
import type { LLMConfig } from './types';

export function listLLMConfigs(): Promise<{ list: LLMConfig[] }> {
  return request<{ list: LLMConfig[] }>('/api/config/llm');
}

export function addLLMConfig(cfg: {
  name: string;
  api_key: string;
  base_url?: string;
  model?: string;
  temperature?: number;
  max_tokens?: number;
}): Promise<{ list: LLMConfig[] }> {
  return request<{ list: LLMConfig[] }>('/api/config/llm', {
    method: 'POST',
    body: JSON.stringify(cfg),
  });
}

export function deleteLLMConfig(name: string): Promise<{ list: LLMConfig[] }> {
  return request<{ list: LLMConfig[] }>(`/api/config/llm/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  });
}

export function setActiveLLMConfig(name: string): Promise<{ list: LLMConfig[] }> {
  return request<{ list: LLMConfig[] }>('/api/config/llm/active', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function health(): Promise<{
  status: string;
  version: string;
  llm_configured: boolean;
  model: string;
}> {
  return request('/api/health');
}

export function stats(): Promise<{ session_count: number; uptime_seconds: number }> {
  return request('/api/stats');
}
