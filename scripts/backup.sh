#!/usr/bin/env bash
# 备份线上 D1 数据库：读取本机 backend/.admin-token，把全部数据下载成 JSON 到 backups/
# 用法：./scripts/backup.sh   （可用环境变量 MQA_API_BASE 指向其他地址）
set -euo pipefail
cd "$(dirname "$0")/.."
API="${MQA_API_BASE:-https://mqa-api.mqa-malite.workers.dev}"
TOKEN_FILE="backend/.admin-token"
if [ ! -f "$TOKEN_FILE" ]; then
    echo "找不到 $TOKEN_FILE（管理员密钥文件）" >&2
    exit 1
fi
mkdir -p backups
OUT="backups/mqa-backup-$(date +%Y-%m-%d-%H%M%S).json"
curl -fsS "$API/v1/admin/backup" -H "x-admin-token: $(cat "$TOKEN_FILE")" -o "$OUT"
echo "已保存到 $OUT（$(wc -c < "$OUT" | tr -d ' ') 字节）"
