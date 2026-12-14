#!/usr/bin/env bash
set -euo pipefail

repo=$GITHUB_REPOSITORY
sha=$GITHUB_SHA
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag=v$version
archive=serp-delta-ingestor-$version.tar.gz
assets=$1
files=("$archive" verification-receipt.json SHA256SUMS serp-delta-ingestor-dashboard.html search-intelligence-dashboard.html example-investigation.json)
expected_assets=$(printf '%s\n' "${files[@]}" | jq -R . | jq -sc sort)
assets=$(cd "$assets" && pwd)
asset_paths=()
for file in "${files[@]}"; do asset_paths+=("$assets/$file"); done

[[ "$PUBLISH_COMMIT" == "$sha" && "$(git rev-parse HEAD)" == "$sha" ]] ||
  { echo "Publish input and checkout must identify the tested commit." >&2; exit 1; }
[[ "$(gh api "repos/$repo" --jq .visibility)" == public ]] ||
  { echo "The destination must be public before publishing." >&2; exit 1; }
current_main() {
  test "$(git ls-remote --exit-code origin refs/heads/main)" = "$sha"$'\t'refs/heads/main
}
current_main
(cd "$assets" && sha256sum --check SHA256SUMS)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
releases=$(gh api --paginate "repos/$repo/releases" |
  jq -sc --arg tag "$tag" '[.[][] | select(.tag_name == $tag)]')
if [[ "$(jq length <<< "$releases")" == 0 ]]; then
  test -z "$(git ls-remote origin "refs/tags/$tag")"
  awk -v version="$version" '
    /^# / { if (found) exit; found = ($0 == "# " version) }
    found { print }
  ' CHANGELOG.md > "$scratch/notes.md"
  test -s "$scratch/notes.md"
  gh release create "$tag" --repo "$repo" --target "$sha" --title "$version" --draft \
    --notes-file "$scratch/notes.md" "${asset_paths[@]}"
else
  test "$(jq length <<< "$releases")" = 1
fi
metadata=$(gh release view "$tag" --repo "$repo" --json targetCommitish,isDraft,assets)
jq -e --arg sha "$sha" --argjson expected_assets "$expected_assets" \
  '.targetCommitish == $sha and ([.assets[].name] | sort) == $expected_assets' \
  <<< "$metadata" >/dev/null
if jq -e .isDraft <<< "$metadata" >/dev/null; then
  mkdir "$scratch/draft"
  gh release download "$tag" --repo "$repo" --dir "$scratch/draft"
  for file in "${files[@]}"; do cmp "$assets/$file" "$scratch/draft/$file"; done
  current_main
  gh release edit "$tag" --repo "$repo" --draft=false
fi
test "$(git ls-remote --exit-code origin "refs/tags/$tag")" = "$sha"$'\t'"refs/tags/$tag"
for file in "${files[@]}"; do
  curl --disable --fail --silent --show-error --location --retry 4 --retry-all-errors --max-time 60 \
    --output "$scratch/$file" "https://github.com/$repo/releases/download/$tag/$file"
  cmp "$assets/$file" "$scratch/$file"
done
(cd "$scratch" && sha256sum --check SHA256SUMS)
bash tools/check-dashboard.sh "$scratch/serp-delta-ingestor-dashboard.html" "$scratch/verification-receipt.json"
bash tools/check-intelligence.sh "$scratch/search-intelligence-dashboard.html"
node bin/intelligence.mjs "$scratch/example-investigation.json" "$scratch/replay"
cmp "$scratch/search-intelligence-dashboard.html" "$scratch/replay/decision.html"
echo "Verified public release $tag at $sha"
