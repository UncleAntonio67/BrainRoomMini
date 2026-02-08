# 竞技双人小程序（五子棋 + 策略桌球）

项目位置：`D:/Project/Miniprogram/BrainRoomMini`

## 架构与技术栈

- 微信小程序原生开发（组件化）
- 全局状态：`miniprogram/store/globalStore.js`
- 网络封装：`miniprogram/utils/request.js`
- 实时通信：`miniprogram/utils/wsClient.js`（可选，未配置 `wsUrl` 时自动降级）
- 物理算法：`miniprogram/utils/physics2d.js`（2D 向量与碰撞）

## 当前功能

- 微信一键登录（云函数 `login`）
- 大厅：选择游戏、联机创建房间、人机模式、房间号加入
- 房间：准备、开局、进入游戏、分享好友
- 五子棋：Canvas 棋盘渲染，支持联机与人机
- 策略桌球：Canvas 台面渲染，支持联机与人机
  - 力度/角度控制
  - 球体碰撞 + 墙体反弹 + 摩擦衰减
  - 袋口判定、犯规判定、回合切换
  - 实时比分与战报

## UI 规范

- 主背景：`#1a1a1a`
- 强调色：`#00ff88`、`#ffd700`
- 风格：极简竞技 + Glassmorphism + 进入动画

## 云环境与数据库

- 云环境：`cloud1-9gf0kg4bcef8b41d`
- 数据集合（方案 B 前缀隔离）：
  - `brm_users`
  - `brm_rooms`
  - `brm_score_records`

## 云函数

需要上传并部署：

- `login`
- `createRoom`
- `joinRoom`
- `listRooms`
- `updateRoomState`
- `finishGame`
- `leaveRoom`

> 修改过云函数代码后，请在微信开发者工具里重新部署后再测试。

## 分享与联机

- 房间页支持 `open-type="share"`
- 分享参数携带 `roomNo`
- 好友点击分享卡片后可直接进入房间页并尝试入房
