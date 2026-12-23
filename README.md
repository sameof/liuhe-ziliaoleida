# 六合资料雷达（合规归档版）— MVP

本项目是一个公开资料归档与统计研究原型。它不提供选号建议、中奖预测、投注引导或博彩交易功能。上线前请确认目标地区对相关内容传播、会员收费和数据抓取的法律要求。

## 技术栈
- Cloudflare Workers + Static Assets
- Cloudflare D1
- 原始来源与更新时间留档
- 会员状态字段预留；当前不接入真实支付

## 部署前准备
1. 在 Cloudflare 创建 D1 数据库，记录 database_id。
2. 修改 `wrangler.toml` 中的 `database_id`。
3. 安装 Node.js 与 Wrangler：`npm install`、`npx wrangler login`。
4. 初始化数据库：`npx wrangler d1 execute liuhe_db --file=./schema.sql`。
5. 本地测试：`npm run dev`。
6. 部署：`npm run deploy`。

## 管理员
部署后设置 Worker secret：
`npx wrangler secret put ADMIN_KEY`
输入一段足够长的随机密钥。通过请求头 `X-Admin-Key` 调用管理接口。

## 当前功能
- 手机端黑金风格首页
- 展示归档记录与来源状态
- 管理员可录入/更新公开资料归档
- 注册/登录接口骨架（密码使用 PBKDF2，session 使用 HttpOnly Cookie）
- 会员等级、到期时间字段预留；不含支付和自动续费
- 不包含自动抓取第三方网站；只允许录入经核实且允许使用的公开来源

## 重要
此版本是可运行原型，不是生产级会员/支付系统。正式开放用户注册前，需补充邮箱验证、速率限制、隐私政策、数据删除流程、CSRF 防护和安全审计。
