export async function api<T = any>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let error: unknown;
  for (let attempt = 0; attempt < (method === 'GET' ? 2 : 1); attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`/couple/api/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data),
        signal: controller.signal,
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.message || '门店暂时忙不过来');
      return value;
    } catch (e) {
      error = e;
      if (attempt === 0 && method === 'GET') await new Promise((r) => setTimeout(r, 600));
    } finally {
      clearTimeout(timeout);
    }
  }
  if (error instanceof Error && error.name !== 'AbortError' && error.message !== 'Failed to fetch')
    throw error;
  throw new Error('网络有点慢，请检查连接后重试');
}
export const date = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export const status: Record<string, string> = {
  pending: '待接单',
  accepted: '制作中',
  completed: '已完成',
  cancelled: '已取消',
};
