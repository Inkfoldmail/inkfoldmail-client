#!/bin/sh
# Checks that prototype/ is still the imported source, byte for byte.
#   tools/verify-import.sh                 against prototype/IMPORT.sha256
#   tools/verify-import.sh <website dir>   also against a checkout of the source at the recorded commit
# Run it on a clean tree: files that the prototype's build writes count as extra files.
set -eu
LC_ALL=C
export LC_ALL
unset CDPATH # it would redirect the relative cd below

die() { echo "verify-import: $*" >&2; exit 1; }

[ $# -le 1 ] || die "usage: tools/verify-import.sh [path to a checkout of the source]"
proto=$(cd "$(dirname "$0")/../prototype" && pwd) || die "no prototype/ folder"

if command -v sha256sum >/dev/null 2>&1; then sha() { sha256sum; }
elif command -v shasum >/dev/null 2>&1; then sha() { shasum -a 256; }
else die "needs sha256sum or shasum"; fi

# Reads paths relative to folder $1, writes "<hash>  <path>" for each.
hash_files() {
  while IFS= read -r f; do
    if [ -L "$1/$f" ]; then h=symlink
    elif [ -r "$1/$f" ]; then h=$(sha < "$1/$f"); h=${h%% *}
    else h=unreadable; fi
    printf '%s  %s\n' "$h" "$f"
  done
}

# compare <name> <expected list> <actual list>
compare() {
  [ -n "$2" ] || die "$1 lists no files"
  { printf '%s\n' "$2" | sed 's/^/E /'; printf '%s\n' "$3" | sed 's/^/A /'; } | awk -v name="$1" '
    { line = substr($0, 3); i = index(line, "  "); h = substr(line, 1, i - 1); p = substr(line, i + 2) }
    $1 == "E" && (p in want) { print "repeated: " p; bad++; next }
    $1 == "E" { want[p] = h; n++; next }
    i == 0 { next }
    !(p in want) { print "extra:   " p; bad++; next }
    { if (want[p] != h) { print "differs: " p; bad++ }; delete want[p] }
    END {
      for (p in want) { print "missing: " p; bad++ }
      if (bad) { print "FAIL: " bad " file(s) do not match " name; exit 1 }
      print "OK: " n " files match " name
    }'
}

actual=$(cd "$proto" && find . ! -type d ! -path ./ASSETS.md ! -path ./IMPORT.sha256 | sed 's|^\./||' | sort | hash_files "$proto")
status=0
compare "prototype/IMPORT.sha256" "$(cat "$proto/IMPORT.sha256")" "$actual" || status=1

if [ $# -eq 1 ]; then
  commit=$(sed -n 's/^- Source commit: `\([0-9a-f]\{40\}\)`$/\1/p' "$proto/ASSETS.md")
  [ -n "$commit" ] || die "prototype/ASSETS.md records no source commit"
  head=$(git -C "$1" rev-parse HEAD) || die "$1 is not a git checkout"
  [ "$head" = "$commit" ] || die "the source is at $head, the import was made from $commit"
  src=$(git -C "$1" rev-parse --show-toplevel)/app-prototypes
  [ -d "$src" ] || die "the source has no app-prototypes/ folder"
  [ -z "$(git -C "$src" status --porcelain -- .)" ] || die "the source checkout has local changes in app-prototypes/"
  # The three folders that the import leaves out; prototype/ASSETS.md says why.
  expected=$(git -C "$src" ls-files . | sed -e '/^release\//d' -e '/^screenshots\//d' -e '/^admin\/screenshots\//d' | sort | hash_files "$src")
  compare "the source at $commit" "$expected" "$actual" || status=1
fi
exit $status
