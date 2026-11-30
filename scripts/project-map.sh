#!/usr/bin/env bash
# ai-repo-kit: managed file. Re-running install.sh updates it.
#
# "What is this project?" map, the first step of an audit. Read-only: it changes nothing.
#   scripts/project-map.sh            human-readable map
#   scripts/project-map.sh --files    only the source-file list (one path per line), for the audit ledger
#
# It finds the stacks, tree, entry points, routes, migrations, env var names and
# external services by file names and grep. It is a starting point for reading the
# code, not a substitute for it: confirm each guess in the source.

set -uo pipefail
ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$ROOT" || exit 2

MODE=map
case "${1:-}" in
  --files) MODE=files ;;
  -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
  "") ;;
  *) echo "unknown option: $1" >&2; exit 2 ;;
esac

if [ -t 1 ]; then B=$'\033[1m'; N=$'\033[0m'; else B=""; N=""; fi
h() { printf '\n%s== %s ==%s\n' "$B" "$1" "$N"; }
none() { [ -n "$1" ] && printf '%s\n' "$1" || echo "  (none found)"; }

# Every file git would commit (tracked + untracked-not-ignored), minus vendored and generated output.
all_files() {
  if git rev-parse --git-dir >/dev/null 2>&1; then git ls-files -co --exclude-standard
  else find . -type f -not -path './.git/*' | sed 's#^\./##'; fi \
  | grep -vE '(^|/)(node_modules|vendor|dist|build|out|\.next|\.nuxt|\.expo|coverage|__pycache__|\.venv|venv|target|Pods)/' \
  | grep -vE '(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|uv\.lock|poetry\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|pubspec\.lock)$'
}
FILES=$(all_files | sort)

SRC_RE='\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte|astro|py|go|rs|java|kt|kts|cs|fs|php|rb|dart|swift|m|sql|sh|css|scss|html)$'
SOURCE=$(printf '%s\n' "$FILES" | grep -E "$SRC_RE" | grep -vE '\.(min|d)\.(js|ts)$|(^|/)docs/standards/' \
  | grep -vxE 'scripts/(check|public-ready|project-map)\.sh|\.claude/hooks/verify\.sh|\.githooks/(pre-commit|commit-msg)' || true)

if [ "$MODE" = files ]; then printf '%s\n' "$SOURCE" | grep -v '^$'; exit 0; fi

grep_src() {  # pattern -> "file" list from source files
  [ -n "$SOURCE" ] || return 0
  printf '%s\n' "$SOURCE" | tr '\n' '\0' | xargs -0 grep -lIE "$1" 2>/dev/null | sort -u
}

printf '%sproject map:%s %s\n' "$B" "$N" "$(basename "$ROOT")"

h "1. stacks (from scripts/check.sh)"
if [ -x scripts/check.sh ]; then scripts/check.sh --list 2>/dev/null | sed -n '1p' | sed 's/^/  /'
else echo "  scripts/check.sh not found"; fi

h "2. manifests and frameworks"
for m in package.json pyproject.toml requirements.txt go.mod Cargo.toml pom.xml build.gradle build.gradle.kts composer.json Gemfile pubspec.yaml Dockerfile docker-compose.yml compose.yaml vercel.json netlify.toml fly.toml render.yaml app.json app.config.ts eas.json supabase/config.toml manifest.json public/manifest.json; do
  [ -f "$m" ] && echo "  $m"
done
if [ -f package.json ]; then
  fw=$(grep -oE '"(next|react|react-dom|react-native|expo|vue|nuxt|svelte|@sveltejs/kit|astro|@angular/core|solid-js|express|fastify|hono|@nestjs/core|koa|@trpc/server|prisma|drizzle-orm|@supabase/supabase-js|@tanstack/react-query|swr|zustand|redux|@reduxjs/toolkit|next-pwa|@serwist/next|vite-plugin-pwa|workbox-[a-z-]+|tailwindcss|vitest|jest|@playwright/test)"\s*:\s*"[^"]*"' package.json | tr -d '"' | sed 's/ //g' | sort -u)
  [ -n "$fw" ] && { echo "  package.json frameworks/libs:"; printf '%s\n' "$fw" | sed 's/^/    /'; }
fi
for p in pyproject.toml requirements.txt; do
  [ -f "$p" ] || continue
  fw=$(grep -oiE '(fastapi|django|flask|starlette|sqlalchemy|alembic|pydantic|celery|psycopg[0-9]?|asyncpg|redis|pgvector|httpx|pytest)' "$p" | tr '[:upper:]' '[:lower:]' | sort -u | tr '\n' ' ')
  [ -n "$fw" ] && echo "  $p: $fw"
done

h "3. app type signals"
sig=""
printf '%s\n' "$FILES" | grep -qE '(^|/)(app|pages|src/app|src/pages|src/routes)/' && sig="$sig web-ui"
{ [ -f package.json ] && grep -qE '"(react-native|expo)"' package.json; } && sig="$sig mobile"
{ printf '%s\n' "$FILES" | grep -qE '(^|/)(manifest\.(json|webmanifest)|sw\.(js|ts)|service-worker\.(js|ts))$' \
  || { [ -f package.json ] && grep -qE '"(next-pwa|@serwist/next|vite-plugin-pwa|workbox-[a-z-]+)"' package.json; }; } && sig="$sig pwa"
[ -n "$(grep_src '(express\(\)|fastify\(|new Hono|FastAPI\(|APIRouter\(|http\.HandleFunc|gin\.(Default|New)|chi\.NewRouter|@RestController|Route::|export (async )?function (GET|POST|PUT|PATCH|DELETE))')" ] && sig="$sig http-api"
printf '%s\n' "$FILES" | grep -qE '(^|/)(migrations|drizzle|alembic|prisma)/|schema\.prisma$' && sig="$sig database"
{ [ -f package.json ] && grep -qE '"bin"\s*:' package.json; } && sig="$sig cli"
[ -n "$(grep_src '(openai|anthropic|openrouter|@ai-sdk|langchain|llamaindex|generativeai|google\.genai|bedrock)')" ] && sig="$sig ai"
echo "  ${sig:- (none detected)}"
echo "  (signals only: confirm by reading the entry points below)"

h "4. tree (source files per top-level folder)"
printf '%s\n' "$SOURCE" | grep -v '^$' | awk -F/ '{ d = (NF > 1) ? $1 "/" : "(root)"; n[d]++ } END { for (d in n) printf "%6d  %s\n", n[d], d }' | sort -rn
total=$(printf '%s\n' "$SOURCE" | grep -c . || true)
lines=$(printf '%s\n' "$SOURCE" | grep -v '^$' | tr '\n' '\0' | xargs -0 cat 2>/dev/null | wc -l | tr -d ' ')
echo "  total: $total source files, ~$lines lines (scripts/project-map.sh --files lists them)"

h "5. likely entry points"
none "$(printf '%s\n' "$FILES" | grep -E '(^|/)(main|index|server|app|cli|manage|wsgi|asgi)\.(ts|tsx|js|mjs|py|go|rs|java|kt|php|rb|dart)$|(^|/)cmd/[^/]+/main\.go$|(^|/)(src/)?app/layout\.(tsx|jsx|ts|js)$|(^|/)App\.(tsx|jsx)$|(^|/)middleware\.(ts|js)$' | sed 's/^/  /' | head -n 40)"

h "6. routes and endpoints"
echo "  file-based routes (pages / API handlers):"
none "$(printf '%s\n' "$FILES" | grep -E '(^|/)(src/)?(app|pages)/.*(page|route|layout|loading|error)\.(tsx|jsx|ts|js)$|(^|/)(src/)?pages/.*\.(tsx|jsx|ts|js|vue|astro)$|(^|/)src/routes/.*\+(page|server|layout)(\.server)?\.(ts|js|svelte)$|(^|/)supabase/functions/[^/]+/index\.ts$' | sed 's/^/    /' | head -n 80)"
echo "  code-defined routes (handler registrations):"
none "$(grep_src '(\b(app|router|r|api|server)\.(get|post|put|patch|delete)\(|@(app|router)\.(get|post|put|patch|delete)\(|HandleFunc\(|\.(GET|POST|PUT|PATCH|DELETE)\("|@(Get|Post|Put|Patch|Delete)Mapping|Route::(get|post|put|patch|delete))' | sed 's/^/    /' | head -n 60)"
echo "  server actions:"
none "$(grep_src "^['\"]use server['\"]" | sed 's/^/    /' | head -n 40)"

h "7. data model"
none "$(printf '%s\n' "$FILES" | grep -E '(^|/)(migrations|drizzle|alembic/versions|db/migrations)/|schema\.prisma$|(^|/)models?(/|\.py$)|(^|/)schema\.(ts|sql)$' | sed 's/^/  /' | head -n 60)"
if printf '%s\n' "$FILES" | grep -qE '\.sql$'; then
  tables=$(printf '%s\n' "$FILES" | grep -E '\.sql$' | tr '\n' '\0' | xargs -0 cat 2>/dev/null | tr '[:upper:]' '[:lower:]' \
    | grep -oE 'create (unlogged )?table (if not exists )?("?[a-z0-9_]+"?\.)?"?[a-z0-9_]+"?' | sed -E 's/.* //; s/"//g' | sort -u | tr '\n' ' ')
  [ -n "$tables" ] && echo "  tables in SQL: $tables"
fi

h "8. external services (SDKs and hosts in code)"
for pair in \
  "supabase:@supabase/|supabase\." "postgres:\bpg\b|postgres(ql)?://|psycopg|asyncpg|pgx" "redis:redis|ioredis|upstash" \
  "stripe:stripe" "openai:openai" "anthropic:anthropic" "openrouter:openrouter" "google-ai:generativeai|google\.genai|vertexai|gemini" \
  "aws:aws-sdk|@aws-sdk|boto3" "email:resend|sendgrid|postmark|nodemailer|mailgun" "sms:twilio" "sentry:@sentry/|sentry_sdk" \
  "analytics:posthog|@vercel/analytics|plausible|mixpanel|segment" "auth:next-auth|@auth/|@clerk/|firebase/auth|passport"; do
  name=${pair%%:*}; re=${pair#*:}
  n=$(grep_src "$re" | grep -c . || true)
  [ "$n" -gt 0 ] && printf '  %-12s %s file(s)\n' "$name" "$n"
done

h "9. config and env var names"
for e in .env.example .env.sample .env.template; do
  [ -f "$e" ] && { echo "  $e:"; grep -oE '^[A-Z][A-Z0-9_]*' "$e" | sed 's/^/    /'; }
done
echo "  env vars read in code (names only):"
none "$(printf '%s\n' "$SOURCE" | grep -v '^$' | tr '\n' '\0' | xargs -0 grep -ohIE '(process\.env\.|import\.meta\.env\.|os\.environ(\.get)?\(?\[?["'"'"']|os\.getenv\(["'"'"']|os\.Getenv\(")[A-Z][A-Z0-9_]+' 2>/dev/null \
  | grep -oE '[A-Z][A-Z0-9_]+$' | sort -u | tr '\n' ' ' | sed 's/^/    /')"

h "10. tests and CI"
tests=$(printf '%s\n' "$FILES" | grep -cE '(\.|_)(test|spec)\.[a-z]+$|(^|/)test_[^/]+\.py$|(^|/)(tests?|__tests__|e2e)/' || true)
echo "  test files: $tests"
none "$(printf '%s\n' "$FILES" | grep -E '^\.github/workflows/' | sed 's/^/  /')"

h "11. docs present"
for d in README.md ARCHITECTURE.md SECURITY.md EVALS.md LICENSE AGENTS.md CLAUDE.md .env.example; do
  if [ -f "$d" ]; then echo "  [x] $d"; else echo "  [ ] $d"; fi
done
[ -d docs/decisions ] && echo "  [x] docs/decisions/ ($(find docs/decisions -name '*.md' | grep -c .) ADRs)"

echo
echo "Next: read the entry points and routes above, write the map (app type, layers, data flow, the 3-5 critical"
echo "user flows), then review every file from 'scripts/project-map.sh --files'. See .claude/skills/repo-audit/SKILL.md."
