# gams-models

Local llama.cpp runners for chat and embeddings, managed with Nix and Make.

## Layout

```text
flake.nix   reproducible dev tools: llama.cpp, curl, jq, sqlite, make
Makefile    project commands: download models, run servers, smoke tests
models/     local GGUF files; ignored by git
```

## Requirements

- Nix with flakes enabled
- macOS/Linux supported by nixpkgs `llama-cpp`

On Apple Silicon, the flake enables llama.cpp Metal support.

## Start

```bash
nix develop
make help
```

Download default models:

```bash
make models
```

Defaults:

- Chat: `Qwen/Qwen2.5-0.5B-Instruct-GGUF`, Q4_K_M
- Embeddings: `nomic-ai/nomic-embed-text-v1.5-GGUF`, Q4_K_M

The model files are stored in `./models/` and are not committed.

## Chat server

Terminal 1:

```bash
nix develop
make serve-chat
```

Terminal 2:

```bash
nix develop
make test-chat
```

Or open a tiny terminal chat client:

```bash
make chat
```

The chat client streams answers by default using OpenAI-compatible SSE. To disable streaming:

```bash
node scripts/chat.mjs --no-stream
```

Commands inside the chat client:

```text
/reset   clear conversation history
/exit    quit
```

Endpoint:

```text
POST http://127.0.0.1:8080/v1/chat/completions
```

## Embedding server

Terminal 1:

```bash
nix develop
make serve-embed
```

Terminal 2:

```bash
nix develop
make test-embed
```

Or open a tiny terminal embedding client:

```bash
make embed
```

Single input mode:

```bash
node scripts/embed.mjs --input "The player can double jump after collecting boots."
```

The client prints the returned model, vector dimensions, first few values, and Euclidean norm.

Endpoint:

```text
POST http://127.0.0.1:8081/v1/embeddings
```

## Override models

Use Make variables:

```bash
make model-chat \
  CHAT_MODEL_NAME=my-chat.gguf \
  CHAT_MODEL_URL=https://huggingface.co/org/repo/resolve/main/my-chat.gguf?download=true

make serve-chat CHAT_MODEL=./models/my-chat.gguf
```

Embedding example:

```bash
make model-embed \
  EMBED_MODEL_NAME=my-embed.gguf \
  EMBED_MODEL_URL=https://huggingface.co/org/repo/resolve/main/my-embed.gguf?download=true

make serve-embed EMBED_MODEL=./models/my-embed.gguf EMBED_POOLING=mean
```

## Notes

- `serve-chat` depends on `$(CHAT_MODEL)`, so missing models are downloaded automatically.
- `serve-embed` depends on `$(EMBED_MODEL)`, so missing models are downloaded automatically.
- Keep index/query embedding model, pooling, and preprocessing consistent.
- For larger models, adjust `CHAT_CTX`, `CHAT_GPU_LAYERS`, and model choice.
