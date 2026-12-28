#!/bin/zsh
# Double-click in Finder, or pass the exported JSON as the first argument.
set -eu
setopt pipefail
here="${0:A:h}"
app="/Applications/Blender.app"
exe="$app/Contents/MacOS/Blender"
if [[ ! -x "$exe" ]]; then
  print -u2 "请检查应用程序文件夹里的 Blender.app。"
  exit 1
fi
if (( $# == 0 )); then
  pick="$(/usr/bin/osascript -e 'POSIX path of (choose file with prompt "选择网页导出的 tarot-draw.json" of type {"public.json"})')" || exit 0
else
  pick="${1:A}"
fi
if [[ ! -f "$pick" || "${pick:e:l}" != json ]]; then
  print -u2 "请选择「导出牌序」保存的 JSON 文件。"
  exit 1
fi
target="$here/replays/$(/bin/date +%Y%m%d-%H%M%S)-$$.blend"
"$exe" --background --factory-startup --python-exit-code 1 --python "$here/build_scene.py" -- --draw "$pick" --save "$target"
print "已生成 $target"
if [[ "${2:-}" != '--build-only' ]]; then
  /usr/bin/open -n -a "$app" "$target"
fi
