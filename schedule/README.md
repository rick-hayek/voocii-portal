# Portal AI Trending Cron / Schedule Task

This folder contains a standalone, fully self-contained Python script to fetch the top 100 trending AI/LLM repositories from GitHub, compute weekly star velocity, automatically generate/copy summaries, and write the data directly to the PostgreSQL database.

It is designed to be easily copied to any location/server and run independently of the main project files.

## Files

- `fetch_trending.py`: The main Python script.
- `requirements.txt`: Python package requirements.
- `run.sh`: Shell wrapper script that manages virtual environment creation, dependencies installation, and script execution automatically.

## Configuration (.env)

The script reads configurations from the following environment variables (which can be defined in a `.env` file either in the script directory, in the current working directory, or in the parent directory):

```env
# 1. PostgreSQL Database URL (Required)
DATABASE_URL="postgresql://username:password@localhost:5432/dbname?schema=public"

# 2. GitHub Token (Optional but highly recommended to avoid API rate limits)
GITHUB_TOKEN="your_github_personal_access_token"

# 3. Trending Fetch Limit (Optional, number of repos to fetch & save, default: 100)
TRENDING_FETCH_LIMIT=100

# 4. AI Summarization Configuration (Optional, omit if you don't want automated summaries)
AI_API_KEY="your_openai_or_deepseek_api_key"
AI_API_BASE="https://api.openai.com/v1"  # Optional custom base (e.g. for DeepSeek, OpenRouter, etc.)
AI_MODEL="gpt-4o-mini"                   # Optional model designation
```

## How to Run

### 1. Manual Execution

Simply run the wrapper shell script:
```bash
./run.sh
```
This script will:
1. Automatically create a local virtual environment in `.venv/` if not present.
2. Install/update the dependencies listed in `requirements.txt`.
3. Load the `.env` configuration.
4. Execute `fetch_trending.py` to update your database.

---

### 2. Automating on macOS (LaunchAgent 自动定时任务)

在 macOS 上，推荐使用系统原生且支持休眠唤醒补跑的 `LaunchAgent`。已配置每周日 **10:00 (上午)** 和 **22:00 (晚上)** 各执行一次，执行日志自动写入 `schedule/cron.log`。

1. **安装/启用服务**：
   ```bash
   cp /Users/rick/src/portal/schedule/com.portal.fetch-trending.plist ~/Library/LaunchAgents/
   launchctl load -w ~/Library/LaunchAgents/com.portal.fetch-trending.plist
   ```

2. **常用管理命令**：
   - 查看任务状态：`launchctl list | grep fetch-trending`
   - 手动立即触发一次：`launchctl start com.portal.fetch-trending`
   - 停止/卸载任务：`launchctl unload ~/Library/LaunchAgents/com.portal.fetch-trending.plist`
   - 查看执行日志：`tail -f /Users/rick/src/portal/schedule/cron.log`

---

### 3. Alternative: Linux / System Crontab (传统 Cron 定时任务)

若在 Linux 或通过系统 crontab 运行，可使用如下规则（每周日 10:00 与 22:00）：

```bash
crontab -e
```

添加以下内容：
```text
0 10,22 * * 0 /Users/rick/src/portal/schedule/run.sh >> /Users/rick/src/portal/schedule/cron.log 2>&1
```
