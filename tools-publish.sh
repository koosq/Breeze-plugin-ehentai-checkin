#!/usr/bin/env bash
# 用法：GH_USER=你的用户名 GH_TOKEN=ghp_xxx ./tools-publish.sh
set -euo pipefail
: "${GH_USER:?需要 GH_USER}"
: "${GH_TOKEN:?需要 GH_TOKEN（repo 权限的 PAT）}"
REPO=Breeze-plugin-ehentai-checkin
ASSET=../ehentai-checkin/breeze-plugin-ehentai-checkin.bundle.cjs
API=https://api.github.com/repos/$GH_USER/$REPO

echo "== 1/4 创建仓库（已存在则跳过）"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/../user/repos" \
  -H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" \
  -d "{\"name\":\"$REPO\",\"description\":\"Breeze 插件：e-hentai 阅读器 + 每日签到（黎明问候）\",\"private\":false}" || true
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH "$API" \
  -H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" \
  -d "{\"has_issues\":true,\"has_wiki\":false}" || true

echo "== 2/4 推送 main + tag（token 不落进 .git/config）"
git push "https://x-access-token:$GH_TOKEN@github.com/$GH_USER/$REPO.git" main:refs/heads/main --force
git push "https://x-access-token:$GH_TOKEN@github.com/$GH_USER/$REPO.git" --tags --force
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$GH_USER/$REPO.git"

echo "== 3/4 创建 release（tag=0.2.0）"
REL_ID=$(curl -s -X POST "$API/releases" \
  -H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" \
  -d "{\"tag_name\":\"0.2.0\",\"name\":\"0.2.0 每日签到\",\"body\":$(python3 -c 'import json,sys;print(json.dumps(open("RELEASE-NOTES.md",encoding="utf-8").read()))')}" \
  | python3 -c 'import json,sys;print(json.load(sys.stdin).get("id",""))')
echo "release id: $REL_ID"

echo "== 4/4 上传 bundle 资产"
curl -s -X POST "https://uploads.github.com/repos/$GH_USER/$REPO/releases/$REL_ID/assets?name=$(basename "$ASSET")" \
  -H "Authorization: Bearer $GH_TOKEN" -H "Content-Type: application/octet-stream" \
  --data-binary "@$ASSET" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("asset:",d.get("browser_download_url") or d)'

echo "完成：https://github.com/$GH_USER/$REPO"
