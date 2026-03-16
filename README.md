# 幼儿园英语复习点读站

一个适合幼儿园中班英语复习的网页：
- 每周主题可新增，并保留历史回顾
- 单词和句子都支持点击朗读
- 主题海报上可放多个喇叭热点，孩子点击就会发音
- 端口固定为 `8503`（不影响已有 `8501/8502`）

## 目录

- `public/index.html`：页面
- `public/app.js`：点读逻辑（浏览器语音）
- `public/themes.json`：所有周主题数据
- `public/assets/themes/...`：每周海报图片
- `deploy/setup_remote.sh`：服务器首次初始化服务
- `deploy/deploy.sh`：每次更新网站一键发布

## 本地预览

```bash
cd kindergarten-english-review/public
python3 -m http.server 8503
```

打开 `http://127.0.0.1:8503`

## 首次部署到腾讯云（端口 8503）

1. 登录服务器后执行初始化（只需一次）

```bash
# 在你本地项目目录执行：
scp -P 22 deploy/setup_remote.sh <ssh_user>@122.152.204.160:/tmp/setup_remote.sh
ssh -p 22 <ssh_user>@122.152.204.160 'bash /tmp/setup_remote.sh'
```

2. 每次发布执行

```bash
./deploy/deploy.sh <ssh_user> 122.152.204.160 22
```

3. 访问

- `http://122.152.204.160:8503`

## 换成本周海报图

当前内置了占位图：
- `public/assets/themes/im-hungry/poster-placeholder.svg`

请把你满意的卡通图放到：
- `public/assets/themes/im-hungry/poster.png`

无需改代码，页面会自动优先用 `poster.png`。

## 每周新增一个主题（保留历史）

1. 新建目录 `public/assets/themes/<week-id>/`
2. 放入该周图片 `poster.png`
3. 参考 `scripts/theme-template.json`，在 `public/themes.json` 顶部新增一条主题 JSON
4. 运行 `./deploy/deploy.sh <ssh_user> 122.152.204.160 22`

建议：把新周主题放在 `themes.json` 最前面，这样默认先显示最新一周。

## 中文语音识别（手机/平板）

“中文说词点读”支持按住录音识别：
- 访客端和管理员端都可以按住按钮说中文，松开后自动识别
- 识别成功后会自动匹配英文并朗读
- 仍保留手动输入中文作为兜底

后端需要配置腾讯云一句话识别密钥（环境变量）：

```bash
TENCENT_ASR_SECRET_ID=你的SecretId
TENCENT_ASR_SECRET_KEY=你的SecretKey
```

未配置时，接口会返回“语音识别服务未配置”，页面可继续使用手动输入。

## 说明

- 英文朗读使用浏览器内置 Web Speech API（Chrome/Edge 推荐）
- 中文识别走服务端腾讯云 ASR
- 页面支持鼠标点击和触摸点击
