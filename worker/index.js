/* ============================================================
   甜甜 IPA · 收款与发码服务（Cloudflare Worker）
   ------------------------------------------------------------
   作用：把「支付宝私钥」和「付费包直链」都藏在服务端。
   网页只负责显示二维码，永远拿不到私钥，也拿不到 .ipa 地址。
   ============================================================ */

/* ---------- 商品目录：价格与真实下载地址只存在这里 ---------- */
const CATALOG = {
  '7': {
    name: '抖音（液态玻璃）',
    price: 1,
    url: 'https://pan.puaaa.cn/d/%E4%B8%8D%E6%9B%B4/%E6%8A%96%E9%9F%B341.5.0.ipa'
  }
};

/* ---------- 远程链接清单：换包只改仓库里的 links.json，不用动这里 ---------- */
const LINKS_URLS = [
  'https://raw.githubusercontent.com/iosyyds/liquid-ipa/main/links.json',
  'https://cdn.jsdelivr.net/gh/iosyyds/liquid-ipa@main/links.json'
];
let linksCache = null, linksAt = 0, linksFailAt = 0;

/* 读远程清单，最多等 2.5 秒；读不到就用代码里的兜底值，绝不让下单卡住 */
async function liveLinks() {
  if (linksCache && Date.now() - linksAt < 60000) return linksCache;
  if (linksFailAt && Date.now() - linksFailAt < 30000) return linksCache || {};
  for (const u of LINKS_URLS) {
    let timer = null;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (ctrl) timer = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Math.floor(Date.now() / 60000), {
        cf: { cacheTtl: 60 }, signal: ctrl ? ctrl.signal : undefined
      });
      if (!r.ok) continue;
      const j = await r.json();
      if (j && typeof j === 'object' && !Array.isArray(j)) {
        linksCache = j; linksAt = Date.now(); linksFailAt = 0;
        return j;
      }
    } catch (e) {
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  linksFailAt = Date.now();
  return linksCache || {};
}

/* 商品信息 = 代码里的底价 + links.json 的覆盖值（链接、名称、价格都能远程改） */
function resolveItem(app, links) {
  const base = CATALOG[app];
  if (!base) return null;
  const item = { name: base.name, price: base.price, url: base.url };
  const ov = links && links[app];
  if (ov && typeof ov === 'object') {
    if (ov.url) item.url = String(ov.url);
    if (ov.name) item.name = String(ov.name);
  }
  return item;
}

/* 下单/目录用：全部取自代码，不依赖任何外部请求，保证秒回 */
function quickItem(app) {
  const base = CATALOG[app];
  if (!base) return null;
  return { name: base.name, price: base.price, url: base.url };
}

/* 老订单兼容：早期商品号 -> 当前商品号，付过款的老客户用旧单号也能下新包 */
const ALIAS = { '5': '7' };

const GW = 'https://openapi.alipay.com/gateway.do';
const ALLOW_ORIGINS = [
  'https://ipa.xkbk.cn',
  'http://127.0.0.1:8788',
  'http://localhost:8788'
];

/* ---------- 工具 ---------- */
function bjStamp() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

let keyCache = null;
let keyCacheSrc = '';
async function privKey(env) {
  if (keyCache && keyCacheSrc === env.ALIPAY_PRIV) return keyCache;
  const der = Uint8Array.from(atob(env.ALIPAY_PRIV.replace(/[\s\r\n]/g, '')), c => c.charCodeAt(0));
  keyCache = await crypto.subtle.importKey(
    'pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']
  );
  keyCacheSrc = env.ALIPAY_PRIV;
  return keyCache;
}

async function sign(content, env) {
  const k = await privKey(env);
  const buf = new Uint8Array(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', k, new TextEncoder().encode(content)
  ));
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

async function alipay(method, biz, env) {
  const p = {
    app_id: env.ALIPAY_APPID, method, format: 'JSON', charset: 'utf-8',
    sign_type: 'RSA2', timestamp: bjStamp(), version: '1.0',
    biz_content: JSON.stringify(biz)
  };
  const content = Object.keys(p).sort().map(k => k + '=' + p[k]).join('&');
  p.sign = await sign(content, env);
  const res = await fetch(GW + '?charset=utf-8', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: new URLSearchParams(p).toString()
  });
  return await res.json();
}

function pick(r, method) {
  if (!r) return {};
  return r[method.replace(/\./g, '_') + '_response'] || {};
}

function newNo() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const t = Date.now().toString(36).toUpperCase();
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  let r = '';
  for (const x of b) r += A[x % A.length];
  return 'IPA' + t + r;
}

function parsePass(s) {
  if (!s) return null;
  try { return JSON.parse(decodeURIComponent(s)); } catch (e) {}
  try { return JSON.parse(s); } catch (e) {}
  return null;
}

/* 订单是否真的付款了，并且是本目录里的商品、金额对得上 */
async function inspect(no, env) {
  if (!no) return { ok: false, why: '缺少订单号' };
  /* 两种单号都认：本站 IPA 单号，或支付宝交易号（用户可在支付宝账单里直接看到） */
  let biz;
  if (/^IPA[A-Z0-9]{8,28}$/.test(no)) biz = { out_trade_no: no };
  else if (/^\d{16,28}$/.test(no)) biz = { trade_no: no };
  else return { ok: false, why: '格式不对' };
  const d = pick(await alipay('alipay.trade.query', biz, env), 'alipay.trade.query');
  if (d.code !== '10000') return { ok: false, why: d.sub_code || d.code || '查单失败' };
  const st = d.trade_status;
  if (st !== 'TRADE_SUCCESS' && st !== 'TRADE_FINISHED') return { ok: false, why: '未付款' };
  if (!d.out_trade_no) return { ok: false, why: '订单号缺失' };
  const pass = parsePass(d.passback_params);
  const rawApp = pass && pass.k ? String(pass.k) : '';
  const app = ALIAS[rawApp] || rawApp;
  const item = resolveItem(app, await liveLinks());
  if (!item) return { ok: false, why: '商品不符' };
  if (Math.abs(Number(d.total_amount) - item.price) > 0.011) return { ok: false, why: '金额不符' };
  return { ok: true, app, item, outNo: d.out_trade_no, tradeNo: d.trade_no || '', payTime: d.send_pay_date || '' };
}

/* ---------- CORS ---------- */
function corsHeaders(request) {
  const o = request.headers.get('Origin') || '';
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (ALLOW_ORIGINS.indexOf(o) >= 0) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Credentials'] = 'true';
  }
  return h;
}

function json(obj, status, request) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': 'no-store' }, corsHeaders(request))
  });
}

/* ---------- 入口 ---------- */
export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    const path = u.pathname.replace(/\/+$/, '');

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const o = request.headers.get('Origin') || '';
    const needsOrigin = path === '/api/order' || path === '/api/status';
    if (needsOrigin && ALLOW_ORIGINS.indexOf(o) < 0) {
      return json({ error: 'origin' }, 403, request);
    }

    try {
      /* 下单：返回真实收款二维码 */
      if (path === '/api/order') {
        if (request.method !== 'POST') return json({ error: 'method' }, 405, request);
        let body = {};
        try { body = await request.json(); } catch (e) {}
        const app = String(body.app || '');
        const item = quickItem(app);
        if (!item) return json({ error: '商品不存在' }, 404, request);
        const no = newNo();
        const d = pick(await alipay('alipay.trade.precreate', {
          out_trade_no: no,
          total_amount: Number(item.price).toFixed(2),
          subject: '甜甜IPA-' + item.name,
          timeout_express: '15m',
          passback_params: encodeURIComponent(JSON.stringify({ k: app, n: item.name }))
        }, env), 'alipay.trade.precreate');
        if (d.code !== '10000' || !d.qr_code) {
          return json({ error: d.sub_msg || d.msg || '下单失败' }, 502, request);
        }
        return json({ no, qr: d.qr_code, price: item.price }, 200, request);
      }

      /* 查单：只回 true/false，绝不回链接 */
      if (path === '/api/status') {
        const no = (u.searchParams.get('no') || '').toUpperCase();
        const r = await inspect(no, env);
        return json({
          paid: !!r.ok,
          app: r.app || '',
          why: r.ok ? '' : (r.why || ''),
          out: r.outNo || '',
          trade: r.tradeNo || ''
        }, 200, request);
      }

      /* 发码：校验通过才 302 到真实下载地址 */
      if (path === '/api/dl') {
        const no = (u.searchParams.get('no') || '').toUpperCase();
        const r = await inspect(no, env);
        if (!r.ok) {
          return new Response('这个订单还没完成付款，或订单号不正确。', {
            status: 403,
            headers: { 'Content-Type': 'text/plain;charset=utf-8', 'Cache-Control': 'no-store' }
          });
        }
        return new Response(null, {
          status: 302,
          headers: { 'Location': r.item.url, 'Cache-Control': 'no-store' }
        });
      }

      if (path === '/api/catalog') {
        const links = await liveLinks();
        const list = Object.keys(CATALOG).map(k => { const it = resolveItem(k, links); return { id: k, name: it.name, price: it.price }; });
        return json({ list }, 200, request);
      }

      return json({ error: 'not found' }, 404, request);
    } catch (err) {
      return json({ error: (err && err.message) || '服务器异常' }, 500, request);
    }
  }
};
