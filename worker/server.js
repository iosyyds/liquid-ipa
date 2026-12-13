#!/usr/bin/env node
/* ============================================================
   甜甜 IPA · 收款服务（Node 版，零依赖）
   ------------------------------------------------------------
   当 Cloudflare 在你所在网络不可达时，用这个跑在自己的服务器上：
     ALIPAY_APPID=xxx ALIPAY_PRIV=xxx node server.js
   放宝塔：Node 项目 → 启动文件 server.js → 端口 8787
   ============================================================ */

const http = require('http');
const crypto = require('crypto');

const APPID = process.env.ALIPAY_APPID || '';
const PRIV = (process.env.ALIPAY_PRIV || '').replace(/[\s\r\n]/g, '');
const PORT = Number(process.env.PORT || 8787);
const GW = 'https://openapi.alipay.com/gateway.do';

/* 只放行自己的站点 */
const ALLOW_ORIGINS = [
  'https://ipa.xkbk.cn',
  'http://127.0.0.1:8788',
  'http://localhost:8788'
];

/* 商品目录：价格与真实下载地址只存在服务端 */
const CATALOG = {
  '7': {
    name: '抖音（液态玻璃）',
    price: 1,
    url: 'https://pan.puaaa.cn/d/%E4%B8%8D%E6%9B%B4/%E6%8A%96%E9%9F%B341.5.0%20%E7%89%88%E6%9C%AC%E4%B8%BB%E9%A2%98%E5%8C%96.ipa'
  }
};

if (!APPID || !PRIV) {
  console.error('缺少环境变量 ALIPAY_APPID / ALIPAY_PRIV');
  process.exit(1);
}

function bjStamp() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function sign(content) {
  return crypto.createSign('RSA-SHA256').update(content, 'utf8').sign(
    '-----BEGIN PRIVATE KEY-----\n' +
    PRIV.match(/.{1,64}/g).join('\n') +
    '\n-----END PRIVATE KEY-----\n', 'base64'
  );
}

async function alipay(method, biz) {
  const p = {
    app_id: APPID, method, format: 'JSON', charset: 'utf-8',
    sign_type: 'RSA2', timestamp: bjStamp(), version: '1.0',
    biz_content: JSON.stringify(biz)
  };
  const content = Object.keys(p).sort().map(k => k + '=' + p[k]).join('&');
  p.sign = sign(content);
  const body = new URLSearchParams(p).toString();
  const res = await fetch(GW + '?charset=utf-8', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body
  });
  return await res.json();
}

function pick(r, method) {
  if (!r) return {};
  return r[method.replace(/\./g, '_') + '_response'] || {};
}

function newNo() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  const b = crypto.randomBytes(10);
  for (const x of b) r += A[x % A.length];
  return 'IPA' + Date.now().toString(36).toUpperCase() + r;
}

function parsePass(s) {
  if (!s) return null;
  try { return JSON.parse(decodeURIComponent(s)); } catch (e) {}
  try { return JSON.parse(s); } catch (e) {}
  return null;
}

async function inspect(no) {
  if (!no) return { ok: false, why: '缺少订单号' };
  let biz;
  if (/^IPA[A-Z0-9]{8,28}$/.test(no)) biz = { out_trade_no: no };
  else if (/^\d{16,28}$/.test(no)) biz = { trade_no: no };
  else return { ok: false, why: '格式不对' };
  const d = pick(await alipay('alipay.trade.query', biz), 'alipay.trade.query');
  if (d.code !== '10000') return { ok: false, why: d.sub_code || d.code || '查单失败' };
  const st = d.trade_status;
  if (st !== 'TRADE_SUCCESS' && st !== 'TRADE_FINISHED') return { ok: false, why: '未付款' };
  if (!d.out_trade_no) return { ok: false, why: '订单号缺失' };
  const pass = parsePass(d.passback_params);
  const app = pass && pass.k ? String(pass.k) : '';
  const item = CATALOG[app];
  if (!item) return { ok: false, why: '商品不符' };
  if (Math.abs(Number(d.total_amount) - item.price) > 0.011) return { ok: false, why: '金额不符' };
  return { ok: true, app, item, outNo: d.out_trade_no, tradeNo: d.trade_no || '' };
}

function cors(origin) {
  const h = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (ALLOW_ORIGINS.indexOf(origin) >= 0) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Credentials'] = 'true';
  }
  return h;
}

function send(res, status, obj, origin) {
  const b = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json;charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(b)
  }, cors(origin)));
  res.end(b);
}

function readBody(req) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 4096) req.destroy(); });
    req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); }
    });
  });
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const u = new URL(req.url, 'http://x');
  const path = u.pathname.replace(/\/+$/, '');

  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors(origin));
    return res.end();
  }

  if ((path === '/api/order' || path === '/api/status') && ALLOW_ORIGINS.indexOf(origin) < 0) {
    return send(res, 403, { error: 'origin' }, origin);
  }

  try {
    if (path === '/api/order') {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' }, origin);
      const body = await readBody(req);
      const app = String(body.app || '');
      const item = CATALOG[app];
      if (!item) return send(res, 404, { error: '商品不存在' }, origin);
      const no = newNo();
      const d = pick(await alipay('alipay.trade.precreate', {
        out_trade_no: no,
        total_amount: Number(item.price).toFixed(2),
        subject: '甜甜IPA-' + item.name,
        timeout_express: '15m',
        passback_params: encodeURIComponent(JSON.stringify({ k: app, n: item.name }))
      }), 'alipay.trade.precreate');
      if (d.code !== '10000' || !d.qr_code) {
        return send(res, 502, { error: d.sub_msg || d.msg || '下单失败' }, origin);
      }
      return send(res, 200, { no, qr: d.qr_code, price: item.price }, origin);
    }

    if (path === '/api/status') {
      const no = (u.searchParams.get('no') || '').toUpperCase();
      const r = await inspect(no);
      return send(res, 200, {
        paid: !!r.ok, app: r.app || '', why: r.ok ? '' : (r.why || ''),
        out: r.outNo || '', trade: r.tradeNo || ''
      }, origin);
    }

    if (path === '/api/dl') {
      const no = (u.searchParams.get('no') || '').toUpperCase();
      const r = await inspect(no);
      if (!r.ok) {
        res.writeHead(403, { 'Content-Type': 'text/plain;charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end('这个订单还没完成付款，或订单号不正确。');
      }
      res.writeHead(302, { 'Location': r.item.url, 'Cache-Control': 'no-store' });
      return res.end();
    }

    if (path === '/api/catalog') {
      const list = Object.keys(CATALOG).map(k => ({ id: k, name: CATALOG[k].name, price: CATALOG[k].price }));
      return send(res, 200, { list }, origin);
    }

    return send(res, 404, { error: 'not found' }, origin);
  } catch (err) {
    return send(res, 500, { error: (err && err.message) || '服务器异常' }, origin);
  }
}).listen(PORT, () => {
  console.log('IPA 收款服务已启动: http://127.0.0.1:' + PORT);
});
