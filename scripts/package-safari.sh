#!/bin/sh
set -eu

source_dir=".output/safari-mv3"
project_dir=".output/safari-xcode"
project_file="$project_dir/Bloktica/Bloktica.xcodeproj"
derived_data=".output/safari-derived-data"
app_dir="$(pwd)/.output/safari-app"

if [ "$(uname -s)" != "Darwin" ]; then
	printf '%s\n' "Safari packaging requires macOS (xcrun safari-web-extension-converter)." >&2
	exit 1
fi
if [ ! -f "$source_dir/manifest.json" ]; then
	printf '%s\n' "Missing $source_dir/manifest.json; run bun run build:safari first." >&2
	exit 1
fi

xcrun safari-web-extension-converter "$source_dir" \
	--project-location "$project_dir" \
	--app-name Bloktica \
	--bundle-identifier io.github.yusoofsh.bloktica.Bloktica \
	--swift \
	--macos-only \
	--copy-resources \
	--no-open \
	--no-prompt \
	--force

xcrun xcodebuild \
	-project "$project_file" \
	-scheme Bloktica \
	-configuration Release \
	-destination "generic/platform=macOS" \
	-derivedDataPath "$derived_data" \
	CONFIGURATION_BUILD_DIR="$app_dir" \
	MACOSX_DEPLOYMENT_TARGET=13.3 \
	CODE_SIGNING_ALLOWED=NO \
	clean build

if [ ! -d "$app_dir/Bloktica.app" ]; then
	printf '%s\n' "Safari app build did not create $app_dir/Bloktica.app." >&2
	exit 1
fi

printf '%s\n' "Safari Xcode project packaged at $project_dir"
printf '%s\n' "Unsigned Safari app compiled at .output/safari-app/Bloktica.app"
