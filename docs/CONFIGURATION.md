# Screen Dive configuration

Screen Dive's settings come from `src/screendive/config.py` (typed dataclass,
validated on load). This page lists what the code reads; when in doubt, the
docstrings in `config.py` are authoritative.

## Where settings come from

Later sources win:

1. Built-in defaults.
2. `~/.config/screendive/config.toml` (user config; trusted, may set anything).
3. `./screendive.toml` in the working directory (untrusted: it may not set keys,
   endpoints, providers, deciders, safety settings, logging or data paths -
   those keys are ignored with a warning, see `CWD_CONFIG_UNTRUSTED`).
4. Environment variables: `SCREENDIVE_<FIELD>` (upper case), for example
   `SCREENDIVE_MAX_TURNS=10`, `SCREENDIVE_DATA_DIR`, `SCREENDIVE_PROVIDER`,
   `SCREENDIVE_DECIDER`. `SCREENDIVE_POINTER`, `SCREENDIVE_DEXTER_URL`,
   `SCREENDIVE_POINTER_GUARD_BOX` and `SCREENDIVE_DEXTER_ALLOW_CLEARTEXT` map to
   the pointer-lane fields.
5. CLI flags.

An explicit `--config <path>` is trusted like the user config. API keys are
never stored in configuration: `[keys]` only maps a vendor to the *name* of the
environment variable that holds its key.

### Special environment variables

| Variable | Purpose |
| --- | --- |
| `SCREENDIVE_<VENDOR>_BASE_URL` | Override a provider endpoint (e.g. `SCREENDIVE_OLLAMA_BASE_URL`). Plain `http://` to a non-loopback host is refused unless `SCREENDIVE_ALLOW_CLEARTEXT_BASE_URL=1`. |
| `SCREENDIVE_MCP_TOKEN` | Bearer token required by `screendive mcp --http`. |
| `SCREENDIVE_MODELS_DIR` | Where downloaded on-device speech models are kept. |
| `SCREENDIVE_APP_KEYS` | Set by the macOS app when it launches its brain: keys from the login Keychain, passed only to that child process. |
| `SCREENDIVE_KEYCHAIN_SERVICE` | Keychain service name used by the macOS app (`com.zohinx.screendive` by default). |
| `SCREENDIVE_EXIT_WITH_APP` | Set by the macOS app so a brain it started exits with it. |
| `SCREENDIVE_WHISPER_LOCAL_BASE_URL` | Loopback address of a local Whisper server (default `http://127.0.0.1:8178/v1`); non-loopback addresses are refused. |
| `SCREENDIVE_OWNER_TOKEN`, `SCREENDIVE_OWNER_BRAIN` | Set by the macOS app / AppRun when they start a brain, to prove ownership of the loopback brain they launched. |
| `SCREENDIVE_ALLOW_CLEARTEXT_BASE_URL=1` | Allows plain `http://` provider URLs beyond loopback (not recommended: keys and frames travel unencrypted). |

## Configuration keys (selection)

| Key | Default | Meaning |
| --- | --- | --- |
| `provider` | `openrouter:anthropic/claude-haiku-5.5` | Planner model (`vendor:model`). |
| `decider` | `openai:gpt-6-luna` | Fast decision model, or `local` for offline heuristics. |
| `dry_run` | `true` | Never inject input unless explicitly turned off. |
| `max_edge`, `fps`, `jpeg_quality`, `change_threshold`, `heartbeat_s`, `ring_size` | `1280`, `4.0`, `70`, `1.5`, `2.0`, `8` | Screen capture: size cap, frame rate, compression, change gating and frame ring. |
| `display` | `0` | `0` = display under the cursor, otherwise a 1-based display index. |
| `exclude_bundle_ids` | `[]` | Apps hidden from capture. |
| `max_turns` | `0` | `0` = mode default (6, or 10 in Drive); any positive value applies to every mode. |
| `max_seconds`, `max_tokens`, `frames_per_turn` | `120.0`, `600`, `1` | Per-task limits. |
| `coordinate_space` | `auto` | How the planner writes `X Y`: `auto`, `pixels` or `norm1000`. |
| `risk_threshold`, `risk_timeout_s`, `risk_check`, `risk_fast_path` | `0.6`, `2.5`, `mutating`, `true` | Risk check before mutating actions. |
| `confirmations` | `true` | Ask before irreversible actions (send, delete, pay, credentials, quit, close). |
| `drive_allowed` | `false` | Whether clients other than the app that started the brain may use Drive mode. |
| `allowed_providers`, `allowed_deciders` | `[]` | Extra providers/deciders an MCP caller or client may choose (local ones are always allowed). |
| `stt` | `openai:gpt-4o-mini-transcribe` | Speech-to-text spec; `whisper-local` keeps audio on this machine. |
| `stt_language`, `partial_every_s`, `stt_early` | `""`, `1.0`, `auto` | Language hint and partial-transcript timing. |
| `live_provider` | `gemini-live:gemini-live-1` | Preview realtime voice model. |
| `grounder` | `gemini-computer-use:gemini-3.5-flash-lite` | Grounding model; `""` uses accessibility only. |
| `codex_bin`, `codex_effort` | `""`, `low` | ChatGPT-plan provider through the Codex CLI. |
| `ollama` | `{}` | `think = true | false | ["model", ...]` for Ollama reasoning models. |
| `reasoning_effort` | `""` | Reasoning effort sent to OpenAI-compatible servers. |
| `pointer`, `dexter_url`, `pointer_max_seconds`, `pointer_max_presses`, `pointer_guard_box`, `dexter_allow_cleartext` | off by default | Optional Dexter-1 pointer lane (not bundled). |
| `runs_dir`, `log_sessions` | `runs`, `false` | Local timing logs (JSONL). |
| `data_dir` | `~/.screendive` | Data directory (override with `SCREENDIVE_DATA_DIR`). |
| `app_notes` | `true` | Per-app notes included in the planner prompt. |
| `key_envs`, `base_urls` | see `config.py` | Vendor -> environment variable names, vendor -> endpoint URL. |

Example `~/.config/screendive/config.toml`:

```toml
provider = "openrouter:anthropic/claude-haiku-5.5"
decider = "openai:gpt-6-luna"
stt_language = "en"

[base_urls]
ollama = "http://127.0.0.1:11434/v1"

[keys]
openai = "OPENAI_API_KEY"
```

## Providers and backends

- **Planner (`provider`):** `openai:<model>`, `anthropic:<model>`,
  `gemini:<model>`, `openrouter:<model id>`, `deepseek:<model>`,
  `ollama:<model>`, `lmstudio:<model>`, `vllm:<model>`,
  `openai-compatible:<model>`, `chatgpt:` (or `chatgpt:<model>` through the
  signed-in Codex CLI), and the preview realtime/computer-use variants
  (`openai-realtime:`, `gemini-live:`, `gemini-computer-use:`).
- **Decision (`decider`):** `openai:<model>`, `structured:<provider string>`,
  `jev` / `jev:openrouter:...`, `nemotron`, or `local`.
- **Speech-to-text (`stt`):** `openai:gpt-4o-mini-transcribe`,
  `deepseek:asr`, `gemini:<model>`, `whisper-local` (loopback only), or
  on-device models (`parakeet:v3`, `canary:180m-flash`, `whisper:small`,
  `whisper:turbo`) installed with `screendive speech-model install <model>`.

Key environment variables (names only, never values, are ever logged):
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY` / `CLAUDE_API_KEY`, `GEMINI_API_KEY` /
`GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`,
`AI_GATEWAY_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `OLLAMA_API_KEY`,
`DEEPGRAM_API_KEY`, `TYPESAFE_API_KEY`, `DASHSCOPE_API_KEY`,
`SCREENDIVE_DEXTER_KEY`. `.env.example` lists them.

## Where data lives

| Path | Contents |
| --- | --- |
| `~/.screendive/` (or `data_dir` / `SCREENDIVE_DATA_DIR`) | CLI data directory: `app-notes.json`, `client-consent.json`, task store (`tasks.sqlite`), `catalog/`, `runs/`. `screendive doctor` reports its permissions, size and unreadable stores. |
| `~/.config/screendive/config.toml` | User configuration (CLI and brain). |
| `./screendive.toml` | Optional, untrusted working-directory config. |
| `~/Library/Application Support/ScreenDive/` | macOS app: `readiness.json`, `brain.json`, `history.json`. |
| `~/Library/Logs/ScreenDive/` | macOS app: `brain.log`. |
| `~/Library/Keychains/screendive-signing.keychain-db` | macOS local-signing identity used while developing (`make forget-signing` removes it). |
| `~/Library/Preferences/com.zohinx.screendive.plist` | macOS app preferences. |

The brain never writes keys to disk. The macOS app stores keys pasted in
onboarding or Settings in the login Keychain (service `com.zohinx.screendive`)
and passes them only to the brain process it launches.

Screen Dive does not read or write Freefall, SPARK 2.0 or any other
application's configuration, data, logs or credentials.
