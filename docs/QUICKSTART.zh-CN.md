# 快速开始

> **简体中文** · [English](QUICKSTART.md)

从零安装 SoloLexis，配置一个模型，然后完成第一轮练习。

> 返回 [README](../README.zh-CN.md) · 配置细节见 [CONFIGURATION.md](CONFIGURATION.zh-CN.md) · 功能说明见 [FEATURES.md](FEATURES.zh-CN.md)

---

## 1. 选择入口

SoloLexis 是桌面 App。下载安装包，或从源码构建——见下文。

---

## 2. 环境要求

- **运行桌面 App**：macOS 12+ / Windows 10+ / 主流 Linux 发行版。
- **从源码构建**：Rust stable、Node.js 20+。
  - macOS：Xcode 命令行工具。
  - Linux：`libwebkit2gtk-4.1-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`、`patchelf` 等。
- **模型**：本地 [Ollama](https://ollama.com)，或任意 OpenAI 兼容服务（DeepSeek / OpenAI / Moonshot / 智谱 / DashScope / 自建）。

---

## 3. 安装

### 3.1 下载桌面安装包

前往 [GitHub Releases](https://github.com/sky-jiangcheng/sololexis/releases)：

| 平台 | 文件 |
| :--- | :--- |
| macOS（Apple Silicon / Intel） | `SoloLexis_<version>_universal.dmg` |
| Windows | `SoloLexis_<version>_x64-setup.exe` 或 `*.msi` |
| Linux | `SoloLexis_<version>_amd64.AppImage` / `*.deb` |

安装包默认未签名：

- macOS：右键「打开」，或 `xattr -cr /Applications/SoloLexis.app`；
- Windows：SmartScreen 选择「更多信息 → 仍要运行」；
- Linux：`chmod +x SoloLexis*.AppImage`。

### 3.2 从源码构建桌面端

```bash
./scripts/build-desktop.sh --check     # 检查依赖
./scripts/build-desktop.sh             # 构建 + 打包
./scripts/build-desktop.sh --no-bundle # 只编译不打包
```

产物在 `src-tauri/target/release/bundle/`。脚本会自动安装 Tauri CLI 与前端依赖；macOS 上若 dmg 脚本与新版 hdiutil 不兼容，会自动回退。

---

## 4. 首次配置

### 4.1 向导

桌面端首次打开「模型设置」，按提示填写：

1. 选择供应商（内置 8 家预设）；
2. 填模型名；
3. 填 API Key（本地 Ollama 不需要）；
4. 保存。

配置写入 `~/.config/sololexis/config.json`。API Key 只存密文；主密钥自动生成到 `~/.config/sololexis/master.key`（权限 600），也可用 `SOLOLEXIS_MASTER_KEY` 覆盖。

装过旧品牌版本（配置在 `~/.config/zantela` 或更早的 `~/.config/opensay`）时不用手动搬：首启会把 `config.json` 与 `master.key` 复制到新目录、把 `persistence.db_path` 改写到新路径，会话库也一并复制；旧目录保留不动，可作备份。

### 4.2 本地 Ollama 示例

```jsonc
{
  "model": {
    "provider": "ollama",
    "model_id": "qwen2.5:7b",
    "temperature": 0.3,
    "chat": {
      "model_id": "qwen2.5:14b",
      "temperature": 0.7
    }
  }
}
```

### 4.3 三方模型示例

```jsonc
{
  "model": {
    "provider": "deepseek",
    "model_id": "deepseek-chat",
    "temperature": 0.3
  }
}
```

完整字段与混合配置见 [CONFIGURATION.md](CONFIGURATION.zh-CN.md)。

---

## 5. 开始练习

### 5.1 桌面端

1. 新建对话，输入一个话题（或点「话题模板」）；
2. 用英文回答，点发送；
3. 查看四维评分卡与改进建议；
4. 未达标则修改后重发；达标后进入下一轮；
5. 左侧可搜索 / 筛选 / 置顶会话，或打开「错题本」回练低分轮次。

输入区还提供：

- **陪练 / 助力 / 翻译** 切换：助力只聊天、不打分，每句在气泡下给出更优表达；翻译模式你用母语写，系统在气泡下给出目标语言译文，对方直接用目标语言接话，也不用先会写目标语言；
- **自动朗读**：用 TTS 朗读老师反馈；
- **语音输入**：识别结果回填输入框，确认后再发送；
- **设置 → 局域网同步**：让 iOS 端读取只读配置。

---

## 6. 常见问题

| 现象 | 原因与处理 |
| :--- | :--- |
| `HTTP 401: Token not provided` | 请求没带 Authorization：API Key 没填、没保存成功，或主密钥与密文不匹配。重新在设置里填一次 API Key。 |
| `HTTP 401` 且 Key 明明填了 | 确认 `~/.config/sololexis/master.key` 存在且权限 600；删除该文件后重新配置会生成新主密钥。 |
| 换服务后 404 | 检查 `base_url` 是否以 `/v1` 结尾、模型名与服务商控制台一致。 |
| macOS 提示无法验证开发者 | 未签名版本：右键「打开」，或 `xattr -cr /Applications/SoloLexis.app`。 |
| 麦克风无反应 | 浏览器识别依赖 WebView 的 SpeechRecognition；不支持时在配置中把 `asr.engine` 改为 `http` 并填写 `base_url`。 |
| 局域网地址打不开 | 确认手机与电脑在同一网段、服务已开启、配对码正确；服务只接受私有地址。 |

更多排查见 [DEVELOPMENT.md](DEVELOPMENT.zh-CN.md#7-已知边界)。
