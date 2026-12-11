#!/usr/bin/env bash
set -euo pipefail

VERSION=$(node -p "require('./package.json').version")
TAG="v${VERSION}"
ASSETS=(
  dist/glorian-linux-x64
  dist/glorian-linux-x64.sig
  dist/glorian-linux-x64.provenance.json
  dist/glorian-linux-x64.sbom.json
  dist/glorian.blob
  dist/eos.blob
  dist/SHA256SUMS.txt
  docs/evidence/sbom.cdx.json
  docs/evidence/sbom.l0.cdx.json
  docs/evidence/provenance.intoto.jsonl
)

# Use a single read to distinguish missing objects from an API failure.
state=$(gh api graphql \
  -f query='query($owner: String!, $repo: String!, $tag: String!, $ref: String!) {
    repository(owner: $owner, name: $repo) {
      release(tagName: $tag) { isDraft }
      ref(qualifiedName: $ref) { target { oid } }
    }
  }' \
  -f owner="${GITHUB_REPOSITORY%/*}" -f repo="${GITHUB_REPOSITORY#*/}" \
  -f tag="$TAG" -f ref="refs/tags/$TAG" \
  --jq '.data.repository | if . == null then error("Repository unavailable")
    elif .release.isDraft == true then "draft"
    elif .release != null then "published"
    else (.ref.target.oid // "new") end')

case "$state" in
  published)
    echo "Keeping published release $TAG and its assets."
    exit 0 ;;
  draft)
    echo "::error::Release $TAG is a draft. Review it before publishing."
    exit 1 ;;
  new)
    # Claim the tag atomically. Never move a tag another publisher created.
    gh api --method POST "repos/$GITHUB_REPOSITORY/git/refs" \
      -f ref="refs/tags/$TAG" -f sha="$GITHUB_SHA" >/dev/null ;;
  "$GITHUB_SHA") ;; # Retry after a previous run created only the tag.
  *)
    echo "::error::Tag $TAG exists at a different revision. Choose a new version."
    exit 1 ;;
esac

gh release create "$TAG" "${ASSETS[@]}" --repo "$GITHUB_REPOSITORY" --verify-tag \
  --target "$GITHUB_SHA" --title "Glorian System $TAG — SLSA-Attested SEA Release" \
  --notes "SLSA-attested standalone Single Executable Application (SEA) bundle, detached Ed25519 signature, CycloneDX SBOMs, in-toto provenance, and SHA-256 checksums for commit $GITHUB_SHA.

The Linux x64 executable provides --version and --help. For flow plan and the Docker pilot, extract the source archive for this tag and run node bin/eos.mjs flow help with Node 22.18+ or 24."
