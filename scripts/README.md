# Release helper scripts

## Demo asset builder

`build-demo-assets.py` turns two real DeepSeek Harness window screenshots into the README images and animated walkthroughs. It uses [Pillow](https://python-pillow.org/) and Microsoft YaHei / Segoe UI fonts on Windows.

## Capture the two source frames

Use a 1680×998 DSH Desktop window with a throwaway demo project. Do not include personal sessions or secrets in the frame.

1. `workbench.png` — open **WSL 终端** (WSL Terminal) and select **WSL 文件系统** (WSL filesystem) with a demo root such as `/home/you/demo-wsl`.
2. `workspace.png` — click **应用设置** (Apply settings) and wait until DSH opens the new **WSL · demo-wsl** workspace with a blank session.

Captures taken at other sizes or with another sidebar layout need the constants at the top of the script adjusted (`WORKBENCH_SESSION_ROW` and `WORKSPACE_SESSION_ROW`). The script paints over the personal conversation row of each frame before writing anything and keeps the workspace rows visible. Always inspect the generated images before publishing.

## Build

```powershell
python scripts/build-demo-assets.py `
  --workbench .tmp/workbench.png `
  --workspace .tmp/workspace.png `
  --out docs/assets
```

Outputs: `workbench.webp`, `workspace.webp`, `demo.gif` (English captions), and `demo.zh-CN.gif` (Chinese captions). The GIF is a three-slide storyboard — workbench, switched workspace, synced workspace metadata — not a screen recording.

## Plugin market index

`site/index.json` is validated with DSH's `@deepseek-ai/dsh-plugin-market-index` (a dev dependency):

```powershell
npm ci
npm run validate:index
```

Choose the version source:

```powershell
# Before the first npm release: pin the current Git commit.
node scripts/build-market-index.mjs --git <40-hex-commit-sha>

# After publishing to npm: list published npm versions and publish times.
node scripts/build-market-index.mjs --npm
```

`--npm` reads the public registry and includes every non-deprecated version that declares a DSH bundle. Both modes copy `icon.svg` beside the index. Commit the regenerated `site/` files and push to `main`; the `Deploy plugin index` workflow validates and deploys `site/` to GitHub Pages.
