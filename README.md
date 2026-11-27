---
title: 证词裂隙：AI 嫌疑人审讯局（Alibi Fracture）
emoji: 🔍
colorFrom: slate
colorTo: red
sdk: docker
app_port: 7860
domain:
  - llm
tags:
  - AI游戏
  - Multi-Agent
  - 推理审讯
  - AI+∞开发者创作大赛
---

# 证词裂隙：AI 嫌疑人审讯局（Alibi Fracture）

> **2026 AI+∞ 开发者创作大赛第三期 · AI 造游戏参赛作品**
> 目标赛道：**AI 游戏作品 / AI 原生玩法与 Agent 工程实践**

一款拒绝“套壳聊天”、把 **多 Agent 物理记忆隔离 × 量化心理状态机 × 反串台防幻觉护栏 × 刑侦红线交叉对质** 做成核心玩法的数据驱动推理审讯游戏（内置 **3 套完整悬疑案件**）。

## 核心亮点

- **数据驱动三案件卷宗库（Case Blueprint Engine）**：内置 **Case 01《午夜观测站失窃案 · 23:40 的停电》**、**Case 02《拍卖行暗室：被调包的〈星夜草图〉》** 与 **Case 03《超算机房：02:10 的液冷阀门》** 三套完整悬疑案件（共 9 位独立嫌疑人、6 套高精动态 SVG 立绘、多维物证与跨席真相图谱节点），支持自动存盘与随时切换。
- **物理记忆隔离 + 运行期防串台护栏（`validateMemoryIsolation`）**：每位嫌疑人 Agent 仅注入各自亲历的真相节点切片；在实时大模型模式下，引擎会针对被隔离节点的禁区关键词进行运行期扫描，一旦 LLM 试图越界串台泄露他人秘密即自动拦截并写入审计日志。
- **量化心理状态机 & 实时 Canvas 心电测谎示波器**：每位嫌疑人独立维护 `冷静度 / 信任度 / 谎言压力值 / 心率 BPM`，审讯姿态与物证拍脸实时驱动 60fps 示波器波形、角色微表情变化、Web Audio 脉冲音效与可选的浏览器语音朗读（TTS）。
- **交互式「刑侦红线矛盾图谱」 & 裂隙对撞卡**：实时绘制 3 位嫌疑人、跨席矛盾供词红线与已解锁物证网络；击穿防线时呈现「质证之矛 vs 被击穿伪证」对撞横幅并动态解锁隐藏证物；无脑高压低信任则触发 **⚖️ 律师熔断** 锁死席位。
- **Agent 工程观测器（Inspector）& 审计轨迹导出**：游戏内一键查看每个 Agent 的真相节点注入/屏蔽矩阵、防泄露禁词数、逐轮心理 Delta 审计日志，并支持一键导出完整 `agent-audit-trace.json`。
- **双引擎无感切换（零 Key 即玩 + 魔搭 API-Inference 实时 LLM）** ＋ **1080×1350 高清 PNG 结案战报导出**。

## 本地开发与验证

```bash
pnpm install
pnpm test        # 运行多案记忆隔离、反串台拦截、S 级通关链路与律师熔断单元测试
pnpm build       # TypeScript 严格校验 + Vite 生产构建
pnpm dev         # 启动本地开发服务器 (http://localhost:5175)
pnpm start       # 启动生产静态与 /api/interrogate 代理服务 (默认端口 7860)
```

## 部署至魔搭创空间（ModelScope Studio）

- **Docker 模式（推荐）**：直接使用根目录 `Dockerfile`（暴露 `7860` 端口），可在创空间环境变量中配置 `LLM_API_KEY`、`LLM_BASE_URL`（默认 `https://api-inference.modelscope.cn/v1`）、`LLM_MODEL`。
- **Static 模式**：运行 `pnpm build` 后直接托管 `dist/`，零密钥即可开箱体验全部三案玩法，亦可在界面右上角设置中填入 BYOK 密钥体验实时 LLM 推理。
