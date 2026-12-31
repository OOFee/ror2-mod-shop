#!/bin/bash
# Makes a separate modded copy of Risk of Rain 2 on this Mac. The normal game is only read, never changed.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd -P)/files"
game="${ROR2_GAME:-$HOME/Library/Application Support/Steam/steamapps/common/Risk of Rain 2/Risk of Rain 2.app}"
app="${ROR2_MODDED:-$HOME/Applications/Risk of Rain 2 Modded.app}"
fail() { printf '\nSTOPPED: %s\n\n' "$*"; exit 1; }

echo; echo "Risk of Rain 2 mods"
[[ "$app" == *"/Risk of Rain 2 Modded.app" ]] || fail "The modded copy has to be called 'Risk of Rain 2 Modded.app'."
[[ -f "$here/ArtifactOfThought.dll" ]] || fail "The 'files' folder is missing. Unzip the whole folder and keep it together."
[[ -d "$game" ]] || fail "Can't find the native Mac version of Risk of Rain 2.
Install that first (the separate RoR2-Mac download from Jake), then run this again."
grep -q "Steam build $(cat "$here/build.txt")" "$game/Contents/Resources/PortBuild.txt" 2>/dev/null \
    || fail "Your game is a different version from the one these mods were made for. Ask Jake for a newer installer."
pgrep -f "$app/Contents/MacOS" >/dev/null && fail "The modded game is open. Quit it, then run this again."

echo "Copying the game..."
folder="$(dirname "$app")"
mkdir -p "$folder" && work="$(mktemp -d "$folder/.ror2-mods.XXXXXX")" || fail "Couldn't write to $folder"
# The half-made copy is always tidied away, whatever happens.
trap 'rm -rf "${work:?}"' EXIT
new="$work/Risk of Rain 2 Modded.app"
cp -cRp "$game" "$new" 2>/dev/null || cp -Rp "$game" "$work/plain.app" && { [[ -d "$work/plain.app" ]] && new="$work/plain.app"; true; } \
    || fail "Couldn't copy the game. It may need about 5 GB of free space."
echo "Adding the mods..."
osascript -l JavaScript "$here/add-mod.js" "$new/Contents/Resources/Data" "$here/ArtifactOfThought.dll" >/dev/null || fail "Couldn't add the mods."
# What was ticked in the mod shop. Without a list, everything is on.
if [[ -f "$here/picks.txt" ]]; then
    cp "$here/picks.txt" "$new/Contents/Resources/Data/Managed/ArtifactOfThought.picks.txt" || fail "Couldn't add your picks."
fi
xattr -dr com.apple.quarantine "$new" 2>/dev/null
codesign --force --sign - "$new" 2>/dev/null
codesign --verify --deep --strict "$new" || fail "macOS didn't accept the finished copy."
if [[ -e "$app" ]]; then mv "$app" "$work/old.app" || fail "Couldn't replace the older modded copy."; fi
mv "$new" "$app" || fail "Couldn't put the finished copy in place."

printf '\nDone. Open Steam, then open "Risk of Rain 2 Modded" from:\n  %s\n\n' "$folder"
[[ -n "${ROR2_MODDED:-}" ]] || open -R "$app"
