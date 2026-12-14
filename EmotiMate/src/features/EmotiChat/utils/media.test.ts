import { describe, it, expect } from 'vitest';
import { buildAudioUrl, buildExpressionUrl, absoluteUrl } from './media';

const BASE = 'http://127.0.0.1:8081';

describe('buildAudioUrl', () => {
  it('从 qa_folder 生成音频 URL', () => {
    const url = buildAudioUrl('session-1/qa_20260420_120000_abc', 0);
    expect(url).toBe(`${BASE}/output/session-1/qa_20260420_120000_abc/audio/qa_20260420_120000_abc_0000.mp3`);
  });

  it('序号补零到 4 位', () => {
    const url = buildAudioUrl('s/qa_x', 12);
    expect(url).toContain('_0012.mp3');
  });

  it('支持自定义格式', () => {
    const url = buildAudioUrl('s/qa_x', 0, 'wav');
    expect(url).toMatch(/\.wav$/);
  });

  it('已是完整 URL 时原样返回', () => {
    expect(buildAudioUrl('https://cdn.example.com/a.mp3')).toBe('https://cdn.example.com/a.mp3');
    expect(buildAudioUrl('http://x/y.mp3')).toBe('http://x/y.mp3');
  });

  it('处理反斜杠路径', () => {
    const url = buildAudioUrl('session\\qa_test', 0);
    expect(url).toContain('qa_test_0000.mp3');
  });
});

describe('buildExpressionUrl', () => {
  it('生成表情 JSON URL', () => {
    const url = buildExpressionUrl('s/qa_abc', 3);
    expect(url).toBe(`${BASE}/output/s/qa_abc/expression/expr_qa_abc_0003.json`);
  });
});

describe('absoluteUrl', () => {
  it('相对路径补全', () => {
    expect(absoluteUrl('/output/a.mp3')).toBe(`${BASE}/output/a.mp3`);
  });

  it('完整 URL 不变', () => {
    expect(absoluteUrl('https://x/y')).toBe('https://x/y');
  });

  it('空字符串返回空', () => {
    expect(absoluteUrl('')).toBe('');
  });
});
