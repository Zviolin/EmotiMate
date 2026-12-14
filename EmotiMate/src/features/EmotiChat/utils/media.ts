/** 媒体路径工具：音频与表情文件 URL 生成（纯函数）。 */
import { BASE_URL } from '../../../api';

/** 生成音频 URL。传入完整 URL 时原样返回。 */
export function buildAudioUrl(qaFolderOrUrl: string, index = 0, format = 'mp3'): string {
  if (qaFolderOrUrl.startsWith('http://') || qaFolderOrUrl.startsWith('https://')) {
    return qaFolderOrUrl;
  }
  const parts = qaFolderOrUrl.split(/[/\\]/);
  const qaId = parts[parts.length - 1] ?? '';
  const paddedIndex = index.toString().padStart(4, '0');
  return `${BASE_URL}/output/${qaFolderOrUrl}/audio/${qaId}_${paddedIndex}.${format}`;
}

/** 生成表情 JSON URL。 */
export function buildExpressionUrl(qaFolder: string, index: number): string {
  const parts = qaFolder.split(/[/\\]/);
  const qaId = parts[parts.length - 1] ?? '';
  const paddedIndex = index.toString().padStart(4, '0');
  return `${BASE_URL}/output/${qaFolder}/expression/expr_${qaId}_${paddedIndex}.json`;
}

/** 把相对路径补全成绝对 URL。 */
export function absoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
  return `${BASE_URL}${pathOrUrl}`;
}
