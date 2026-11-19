#!/bin/bash
set -e

# Get script folder path
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

# Ensure common PATHs are available (especially when invoked by launchd/cron)
export PATH="/Library/Frameworks/Python.framework/Versions/3.13/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

START_TIME=$(date '+%Y-%m-%d %H:%M:%S')
START_SECONDS=$SECONDS

echo "============================================================"
echo "[$START_TIME] Starting trending fetch task..."
echo "Working directory: $SCRIPT_DIR"
echo "============================================================"

finish() {
    EXIT_CODE=$?
    END_TIME=$(date '+%Y-%m-%d %H:%M:%S')
    ELAPSED=$(( SECONDS - START_SECONDS ))
    echo "------------------------------------------------------------"
    if [ $EXIT_CODE -eq 0 ]; then
        echo "[$END_TIME] Task completed successfully in ${ELAPSED}s."
    else
        echo "[$END_TIME] Task failed with exit code $EXIT_CODE after ${ELAPSED}s."
    fi
    echo "============================================================"
    echo ""
}
trap finish EXIT

echo "Initializing Python environment..."

# 1. Create virtualenv if not exists
if [ ! -d ".venv" ]; then
    echo "Creating virtual environment in .venv..."
    python3 -m venv .venv
fi

# 2. Activate virtualenv
source .venv/bin/activate

# 3. Install/update requirements
echo "Checking and installing dependencies..."
pip install -q -r requirements.txt

# 4. Run script (-u for unbuffered real-time log output)
echo "Running fetch script..."
python -u fetch_trending.py

echo "Done!"
