/**
 * dsh-file-context-menu — host half.
 *
 * 真正的「打开 / 定位」动作由宿主内置的 desktopFiles Remote 完成
 * （客户端调用 ctx.remote.desktopFiles.open），这里不需要重复实现。
 *
 * 宿主半边只留一个自检路由：页面里的客户端半边加载成功时会 POST 一次
 * /dsh-file-context-menu/hello，把时间戳写到系统临时目录。重启 DSH 后
 * 看这个文件就知道插件两端都活着；平时不产生任何业务流量。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** Stable Loader identity. */
export const name = 'dsh-file-context-menu';

const ROUTE = '/dsh-file-context-menu';
const DATA_DIR = join(tmpdir(), 'dsh-file-context-menu');
const READY_FILE = join(DATA_DIR, 'client-ready.json');

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

export function apply(ctx) {
  ctx.inject(['webServer'], (scoped) => {
    scoped.effect(() => scoped.webServer.register({
      kind: 'exact',
      path: ROUTE + '/hello',
      handler: async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'method not allowed' });
          return;
        }
        if (req.headers['x-dsh-file-context-menu'] !== '1') {
          sendJson(res, 403, { ok: false, error: 'missing plugin header' });
          return;
        }
        try {
          await mkdir(DATA_DIR, { recursive: true });
          await writeFile(READY_FILE, JSON.stringify({
            at: new Date().toISOString(),
            agent: String(req.headers['user-agent'] ?? ''),
          }, null, 2), 'utf8');
          sendJson(res, 200, { ok: true });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error) });
        }
      },
    }), 'file-menu: hello route');
  });
}
