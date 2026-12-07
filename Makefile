.DEFAULT_GOAL := help

OPENCODE ?= opencode

.PHONY: help desktop-dev desktop-system

help:
	@printf '%s\n' \
	  'make desktop-dev     Build/watch the GUI and run with the source harness.' \
	  'make desktop-system  Build/watch the GUI and use the installed OpenCode service.' \
	  'Override the installed CLI with OPENCODE=/absolute/path/to/opencode.' \
	  'Run bun install --frozen-lockfile once before either target.'

# electron-vite builds the desktop and watches the renderer during development.
desktop-dev:
	OPENCODE_DESKTOP_REUSE_SERVER=0 OPENCODE_DESKTOP_ISOLATED_SERVER=1 bun run dev:desktop

# Bypass script/dev.ts: it always selects the source or a downloaded CLI.
# As in the Arch package, a symlink supplies the CLI at the expected resource path.
# Reuse mode accepts the running service's version and keeps it alive on GUI exit.
desktop-system:
	@set -eu; \
	cli=$$(command -v "$(OPENCODE)") || { printf '%s\n' 'OpenCode not found. Install it or set OPENCODE=/absolute/path/to/opencode.' >&2; exit 1; }; \
	cli=$$(realpath "$$cli"); \
	version=$$(env -u OPENCODE_VERSION -u OPENCODE_CHANNEL "$$cli" --version); \
	printf 'Using system OpenCode %s (%s)\n' "$$version" "$$cli"; \
	cd packages/desktop; \
	bun run install-electron; \
	bun script/copy-icons.ts local; \
	ln -sfn "$$cli" resources/opencode-cli; \
	printf '%s\n' "$$version" > resources/opencode-cli.version; \
	exec env \
	  -u OPENCODE_DESKTOP_CLI_DEV \
	  -u OPENCODE_DESKTOP_SERVER_CHANNEL \
	  -u OPENCODE_DESKTOP_REUSE_SERVICE_FILE \
	  OPENCODE_CHANNEL=local \
	  OPENCODE_VERSION="$$version" \
	  OPENCODE_DISABLE_CHANNEL_DB=0 \
	  OPENCODE_DESKTOP_REUSE_SERVER=1 \
	  OPENCODE_DESKTOP_ISOLATED_SERVER=0 \
	  OPENCODE_DESKTOP_USER_DATA="$(CURDIR)/.cache/desktop-system" \
	  bunx electron-vite dev
