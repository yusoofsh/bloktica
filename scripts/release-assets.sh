#!/usr/bin/env bash
set -euo pipefail

usage() {
	printf '%s\n' \
		"usage: $0 <sign|verify> <asset-directory> <tag> <version> <certificate-identity> <commit-sha>" >&2
	exit 2
}

mode="${1:-}"
asset_dir="${2:-}"
release_tag="${3:-}"
version="${4:-}"
certificate_identity="${5:-}"
commit_sha="${6:-}"
oidc_issuer="https://token.actions.githubusercontent.com"

[[ "$mode" == "sign" || "$mode" == "verify" ]] || usage
[[ -d "$asset_dir" ]] || {
	printf 'release asset directory does not exist: %s\n' "$asset_dir" >&2
	exit 1
}
[[ "$release_tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
	printf 'release tag must use vX.Y.Z format: %s\n' "$release_tag" >&2
	exit 1
}
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$release_tag" == "v$version" ]] || {
	printf 'release tag %s does not match version %s\n' "$release_tag" "$version" >&2
	exit 1
}
[[ -n "$certificate_identity" ]] || usage
[[ "$certificate_identity" =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/\.github/workflows/release\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
	printf 'unexpected release workflow identity: %s\n' "$certificate_identity" >&2
	exit 1
}
[[ "$commit_sha" =~ ^[0-9a-f]{40}$ ]] || {
	printf 'release commit must be a 40-character SHA: %s\n' "$commit_sha" >&2
	exit 1
}
command -v bun >/dev/null 2>&1 || {
	printf '%s\n' "bun is required; install the toolchain with mise install" >&2
	exit 1
}
command -v cosign >/dev/null 2>&1 || {
	printf '%s\n' "cosign is required; install the toolchain with mise install" >&2
	exit 1
}

archive_names=(
	"bloktica-${version}-chrome.zip"
	"bloktica-${version}-edge.zip"
	"bloktica-${version}-firefox.zip"
	"bloktica-${version}-safari.zip"
	"bloktica-${version}-safari-app.zip"
	"bloktica-${version}-sources.zip"
)
provenance_name="RELEASE-PROVENANCE.json"
payload_names=("${archive_names[@]}" "SHA256SUMS.txt" "$provenance_name")

provenance_contents() {
	printf '{\n'
	printf '  "schemaVersion": 1,\n'
	printf '  "tag": "%s",\n' "$release_tag"
	printf '  "version": "%s",\n' "$version"
	printf '  "commit": "%s",\n' "$commit_sha"
	printf '  "workflowIdentity": "%s",\n' "$certificate_identity"
	printf '  "oidcIssuer": "%s"\n' "$oidc_issuer"
	printf '}\n'
}

assert_exact_files() {
	local expected_mode="$1"
	local expected=()
	local name file base known

	expected=("${archive_names[@]}")
	if [[ "$expected_mode" == "signed" ]]; then
		expected+=("SHA256SUMS.txt" "$provenance_name")
		for name in "${payload_names[@]}"; do expected+=("${name}.sigstore.json"); done
	fi

	for name in "${expected[@]}"; do
		[[ -f "$asset_dir/$name" ]] || {
			printf 'missing release asset: %s\n' "$name" >&2
			exit 1
		}
	done

	while IFS= read -r -d '' file; do
		base="${file##*/}"
		[[ -f "$file" && ! -L "$file" ]] || {
			printf 'unexpected non-regular release entry: %s\n' "$base" >&2
			exit 1
		}
		known=false
		for name in "${expected[@]}"; do
			if [[ "$base" == "$name" ]]; then
				known=true
				break
			fi
		done
		[[ "$known" == "true" ]] || {
			printf 'unexpected release file: %s\n' "$base" >&2
			exit 1
		}
	done < <(find "$asset_dir" -mindepth 1 -maxdepth 1 -print0)
}

verify_checksum_manifest() {
	local expected_names actual_names
	expected_names="$(printf '%s\n' "${archive_names[@]}")"
	actual_names="$({
		awk '
			NF != 2 || length($1) != 64 || $1 !~ /^[0-9a-f]+$/ { exit 2 }
			{ print $2 }
		' "$asset_dir/SHA256SUMS.txt"
	} || {
		printf '%s\n' "SHA256SUMS.txt has an invalid line" >&2
		exit 1
	})"
	[[ "$actual_names" == "$expected_names" ]] || {
		printf '%s\n' "SHA256SUMS.txt does not list the exact expected archives" >&2
		exit 1
	}

	if command -v sha256sum >/dev/null 2>&1; then
		(cd "$asset_dir" && sha256sum --check --strict SHA256SUMS.txt)
	else
		(cd "$asset_dir" && shasum -a 256 -c SHA256SUMS.txt)
	fi
}

verify_provenance() {
	local actual expected
	actual="$(< "$asset_dir/$provenance_name")"
	expected="$(provenance_contents)"
	[[ "$actual" == "$expected" ]] || {
		printf '%s\n' "release provenance does not match the expected tag and commit" >&2
		exit 1
	}
}

verify_signatures() {
	local name
	verify_checksum_manifest
	verify_provenance
	for name in "${payload_names[@]}"; do
		cosign verify-blob \
			--bundle "$asset_dir/${name}.sigstore.json" \
			--certificate-identity "$certificate_identity" \
			--certificate-oidc-issuer "$oidc_issuer" \
			"$asset_dir/$name"
	done
}

if [[ "$mode" == "sign" ]]; then
	assert_exact_files unsigned
	bun scripts/prepare-release-assets.ts \
		--tag "$release_tag" \
		--version "$version" \
		--dir "$asset_dir"
	provenance_contents > "$asset_dir/$provenance_name"
	for name in "${payload_names[@]}"; do
		cosign sign-blob \
			--yes \
			--bundle "$asset_dir/${name}.sigstore.json" \
			"$asset_dir/$name"
	done
fi

assert_exact_files signed
verify_signatures
printf 'verified %s signed release payloads for %s\n' "${#payload_names[@]}" "$release_tag"
