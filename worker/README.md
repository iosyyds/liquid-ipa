# 甜甜 IPA · 收款服务（Cloudflare Worker）部署说明

这个 Worker 的作用只有一件事：**把钱收进来，然后凭订单号发下载地址**。
支付宝私钥、真实下载链接都只存在 Worker 里，网页（GitHub Pages）上搜不到。

---

## 一、先做这件必须做的事：换掉支付宝私钥

旧私钥曾经明文写在网页里已经公开，任何人抄走都能查你的订单、甚至给订单退款。
部署前请到 **支付宝开放平台控制台 → 开发设置 → 接口加签方式（RSA2）→ 查看/修改**，
重新生成一对 2048 位密钥，把新生成的**应用私钥**留好（下一步要用），
并把新**应用公钥**上传到支付宝后台。

旧的私钥从此作废，别人抄到也没用。

---

## 二、部署 Worker（全在浏览器里操作，不用装工具）

1. 打开 `dash.cloudflare.com`，登录后左侧选 **Workers & Pages** → **Create** → **Start with Hello World!** → **Deploy**。
2. 部署完点 **Edit code**，把本目录 `index.js` 的全部内容粘贴进去，覆盖编辑器里原有的示例代码，点 **Deploy**。
3. 回到这个 Worker 的 **Settings → Variables and Secrets**，添加：

   | 名称 | 值 | 类型 |
   | --- | --- | --- |
   | `ALIPAY_APPID` | `2021002181626760` | Text |
   | `ALIPAY_PRIV` | 第一步新生成的**应用私钥**（一整串 base64，不要带 `-----BEGIN` 那几行） | Secret |

   如果保留 `-----BEGIN PRIVATE KEY-----` 头尾，代码里也能识别；只贴中间那串字母更保险。
4. 再回 **Deploy** 一次让变量生效。页面上会显示你的地址，形如
   `https://ipa-api.你的账号前缀.workers.dev`。

把这个地址发我，我在网页里填好 `API_BASE` 再推一次就通了。

---

## 三、网页这边已经改成什么

- 网页里**没有私钥**了（原来那段 `ALIPAY_PRIV` 已整段删除）。
- 网页里**没有付费包地址**了（`pan.puaaa.cn` 那串已从源码移除）。
- 「¥1 购买」→ 请求 Worker 拿二维码 → 每 3.5 秒问 Worker 付没付 → 付了就解锁。
- 下载按钮指向 `Worker/api/dl?no=订单号`，Worker 当场再查一次支付宝订单，确认付款才 302 到真实地址。
  **没付钱的人拿不到这个 302**。
- 支付成功卡片上会显示订单号；换手机、清了浏览器的用户，在页脚「已购买过？用订单号提取下载」里输入订单号即可找回。

---

## 四、接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/api/order` | body `{"app":"5"}`，返回 `{no, qr, price}` |
| GET | `/api/status?no=...` | 返回 `{paid, app, why}`，**不回链接** |
| GET | `/api/dl?no=...` | 付款有效则 302 到真实地址，否则 403 |
| GET | `/api/catalog` | 可选，列出商品与价格 |

- 只放行来源 `https://ipa.xkbk.cn`（本地调试白名单在 `ALLOW_ORIGINS` 里）。
- 校验分四层：订单号格式 → 支付宝查单必须 `TRADE_SUCCESS/TRADE_FINISHED` → `out_trade_no` 回传一致 → `passback_params` 里的商品 id 与金额必须对得上。任一层不过就不发地址。
- 订单号是 `IPA + 时间戳36进制 + 10 位随机字符`（随机来自 `crypto.getRandomValues`），无法枚举。
- 商品价格与下载地址集中在文件顶部 `CATALOG`，改价或换包只改那里。

---

## 五、还剩哪些风险（诚实说明）

1. **买家自己分享**。他付完款能看到最终下载地址，转给别人我们控制不了。想更严就加「每订单限 N 次下载」——需要给 Worker 绑一个 KV 存计数，你要的话我再加。
2. **订单号被转卖**。订单号就是提取凭证，等同提货码，和线下提货单一个性质。
3. Worker 免费额度是每天 10 万次请求，查单每 3.5 秒一次，单笔订单最多几十次，够用。

---

## 六、本地自测（可选）

```bash
cd worker
node -e "
import('./index.js').then(async m=>{
  const env={ALIPAY_APPID:'你的APPID',ALIPAY_PRIV:'你的应用私钥'};
  const r=await m.default.fetch(new Request('https://x/api/order',{method:'POST',headers:{'Content-Type':'application/json','Origin':'http://127.0.0.1:8788'},body:JSON.stringify({app:'5'})}),env);
  console.log(await r.json());
});"
```
