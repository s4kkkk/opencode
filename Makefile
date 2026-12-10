.DEFAULT_GOAL := help

OPENCODE ?= opencode
DESKTOP_USER_DATA ?= $(if $(XDG_CONFIG_HOME),$(XDG_CONFIG_HOME),$(HOME)/.config)/ai.yafo.desktop.dev
export VERSION

.PHONY: help desktop-dev desktop-system archlinux-pkg archlinux-pkg-install upstream-update

help:
	@printf '%s\n' \
	  'make desktop-dev     Build/watch the GUI and run with the source harness.' \
	  'make desktop-system  Build/watch the GUI with a separate profile and the installed OpenCode service.' \
	  'make archlinux-pkg   Build the custom Arch package from this checkout.' \
	  'make archlinux-pkg-install  Build and install the custom Arch package.' \
	  'VERSION=2.5.0 make upstream-update  Prepare a harness merge with the YAFO GUI preserved.' \
	  'Override the installed CLI with OPENCODE=/absolute/path/to/opencode.' \
	  'Override the desktop-system profile with DESKTOP_USER_DATA=/absolute/path/to/profile.' \
	  'For desktop-dev/system, first run bun install --frozen-lockfile.'

# electron-vite builds the desktop and watches the renderer during development.
desktop-dev:
	OPENCODE_DESKTOP_REUSE_SERVER=0 OPENCODE_DESKTOP_ISOLATED_SERVER=1 bun run dev:desktop

# Bypass script/dev.ts: it always selects the source or a downloaded CLI.
# As in the Arch package, a symlink supplies the CLI at the expected resource path.
# Use a separate development profile with release UI settings.
# Reuse mode accepts the running service's version and keeps it alive on GUI exit.
desktop-system:
	@set -eu; \
	cli=$$(command -v "$(OPENCODE)") || { printf '%s\n' 'OpenCode not found. Install it or set OPENCODE=/absolute/path/to/opencode.' >&2; exit 1; }; \
	cli=$$(realpath "$$cli"); \
	version=$$(env -u OPENCODE_VERSION -u OPENCODE_CHANNEL "$$cli" --version); \
	mkdir -p "$(DESKTOP_USER_DATA)"; \
	profile=$$(realpath "$(DESKTOP_USER_DATA)"); \
	printf 'Using system OpenCode %s (%s)\n' "$$version" "$$cli"; \
	printf 'Using GUI profile %s\n' "$$profile"; \
	cd packages/desktop; \
	bun run install-electron; \
	bun script/copy-icons.ts prod; \
	ln -sfn "$$cli" resources/opencode-cli; \
	printf '%s\n' "$$version" > resources/opencode-cli.version; \
	exec env \
	  -u OPENCODE_DESKTOP_CLI_DEV \
	  -u OPENCODE_DESKTOP_SERVER_CHANNEL \
	  -u OPENCODE_DESKTOP_REUSE_SERVICE_FILE \
	  OPENCODE_CHANNEL=prod \
	  OPENCODE_VERSION="$$version" \
	  OPENCODE_DESKTOP_USER_DATA="$$profile" \
	  OPENCODE_DISABLE_CHANNEL_DB=0 \
	  OPENCODE_DESKTOP_REUSE_SERVER=1 \
	  OPENCODE_DESKTOP_ISOLATED_SERVER=0 \
	  OPENCODE_DESKTOP_DISABLE_PROTOCOL_REGISTRATION=1 \
	  bunx electron-vite dev

archlinux-pkg:
	cd archlinux_build && makepkg --syncdeps --force

archlinux-pkg-install:
	cd archlinux_build && makepkg --syncdeps --force --install

# Leaves the update branch in an uncommitted merge for compatibility review.
upstream-update:
	@bash script/upstream-update.sh
