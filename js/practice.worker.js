/* practice.worker.js —— V1.43：翻后随机牌面实时求解 Worker
 * 单个 Worker 只处理一道题；主线程通过 terminate 取消旧请求。
 */
import { buildPostflopQuestion } from './practice-random.js?v=1.44.2';

self.onmessage = ev => {
  const msg = ev.data || {};
  const { type, jobId, lesson, seed } = msg;
  if (type !== 'gen') return;
  try {
    const question = buildPostflopQuestion(lesson, seed);
    if (!question) throw new Error('未知的翻后练习场景：' + (lesson && lesson.id));
    self.postMessage({ type: 'result', jobId, question });
  } catch (err) {
    self.postMessage({ type: 'error', jobId, message: err && err.message ? err.message : String(err) });
  }
};
