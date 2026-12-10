#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

cd "$(git rev-parse --show-toplevel)"
version=${VERSION:-}
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] ||
  fail 'Specify a release version, for example VERSION=2.5.0 make upstream-update.'

[[ -z $(git status --porcelain --untracked-files=normal) ]] ||
  fail 'Commit or stash all changes, including untracked files, before updating.'
for operation in MERGE_HEAD rebase-merge rebase-apply CHERRY_PICK_HEAD REVERT_HEAD; do
  [[ ! -e $(git rev-parse --git-path "$operation") ]] ||
    fail 'Finish or abort the current Git operation before updating.'
done

git remote get-url upstream >/dev/null
base=$(git rev-parse --verify 'refs/heads/main^{commit}')
branch="update-harness-$version"
if git show-ref --verify --quiet "refs/heads/$branch"; then
  fail "Branch $branch already exists. Finish or remove that update branch first."
fi

# Read the list from the same immutable main snapshot used for restoration.
list=$(git show "$base:upstream-protected-paths.txt")
paths=()
while IFS= read -r path || [[ -n $path ]]; do
  [[ -n $path && $path != \#* ]] || continue
  [[ $path != /* && $path != -* && $path != *'..'* && $path != *':'* && $path != *'*'* && $path != *'?'* && $path != *'['* ]] ||
    fail "Invalid protected path $path"
  git cat-file -e "$base:$path" || fail "Protected path is absent from main: $path"
  paths+=(":(top,literal)$path")
done <<< "$list"
((${#paths[@]})) || fail 'The protected path list is empty.'

tag="refs/tags/upstream/v$version"
# An explicit refspec fetches just this release, without importing unprefixed tags.
git fetch --no-tags upstream "refs/tags/v$version:$tag"
release=$(git rev-parse --verify "$tag^{commit}")
if git merge-base --is-ancestor "$release" "$base"; then
  fail "Release v$version is already included in main."
fi

git switch -c "$branch" "$base"
merge_status=0
git -c merge.autoStash=false merge --no-ff --no-commit "$release" || merge_status=$?
# Conflicts are expected. Other failures must not be mistaken for a prepared merge.
git rev-parse --verify -q MERGE_HEAD >/dev/null ||
  fail "Merge stopped without an active merge (exit $merge_status). Inspect branch $branch."

git restore --source="$base" --staged --worktree -- "${paths[@]}"
git diff --quiet "$base" -- "${paths[@]}" || fail 'Protected working-tree paths differ from main.'
git diff --cached --quiet "$base" -- "${paths[@]}" || fail 'Protected index paths differ from main.'

# The GUI stays pinned, except for the label naming the updated harness.
footer=packages/app/src/shell/titlebar/tab-groups-ui.tsx
sed -i "/sidebar\\.browser\\.basedOn/s/version: \"v[^\"]*\"/version: \"v$version\"/" "$footer"
grep -Fq "\"sidebar.browser.basedOn\", { version: \"v$version\" }" "$footer" ||
  fail 'Could not update the upstream version in the GUI footer.'
git add -- "$footer"

printf '\nPrepared %s using upstream v%s.\n' "$branch" "$version"
printf '%s\n' 'Protected paths match the original main snapshot except for the updated GUI version label.'
if [[ -n $(git diff --name-only --diff-filter=U) ]]; then
  printf '%s\n' 'Unresolved conflicts remain outside protected paths:'
  git diff --name-only --diff-filter=U
fi
printf '%s\n' 'The merge remains uncommitted for compatibility review.' \
  'Use git status to inspect it, or git merge --abort to abandon the merge.'
