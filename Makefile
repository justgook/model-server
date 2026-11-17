SHELL := /usr/bin/env bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:

MODELS_DIR ?= ./models

CHAT_MODEL_NAME ?= qwen2.5-0.5b-instruct-q4_k_m.gguf
CHAT_MODEL_URL ?= https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/$(CHAT_MODEL_NAME)?download=true
CHAT_MODEL ?= $(MODELS_DIR)/$(CHAT_MODEL_NAME)
# Optional llama.cpp Hugging Face repo spec, e.g. ggml-org/Qwen3.6-27B-GGUF:Q8_0.
# When set, serve-chat streams/downloads from HF instead of using CHAT_MODEL_URL/CHAT_MODEL.
CHAT_HF_REPO ?=
CHAT_HOST ?= 127.0.0.1
CHAT_PORT ?= 8080
CHAT_CTX ?= 8192
CHAT_GPU_LAYERS ?= 999
CHAT_EXTRA_ARGS ?=
CHAT_ALIAS ?= local-chat

QWEN36_27B_HF_REPO ?= ggml-org/Qwen3.6-27B-GGUF:Q8_0

EMBED_MODEL_NAME ?= nomic-embed-text-v1.5.Q4_K_M.gguf
EMBED_MODEL_URL ?= https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/main/$(EMBED_MODEL_NAME)?download=true
EMBED_MODEL ?= $(MODELS_DIR)/$(EMBED_MODEL_NAME)
EMBED_HOST ?= 127.0.0.1
EMBED_PORT ?= 8081
EMBED_GPU_LAYERS ?= 999
EMBED_POOLING ?= mean
EMBED_ALIAS ?= local-embed

.PHONY: help
help:
	@echo "Targets:"
	@echo "  make models          Download chat + embedding models if missing"
	@echo "  make model-chat      Download chat model if missing"
	@echo "  make model-embed     Download embedding model if missing"
	@echo "  make serve-chat      Run OpenAI-compatible /v1/chat/completions server"
	@echo "  make serve-qwen36-27b Run Qwen3.6-27B via llama.cpp HF repo"
	@echo "  make serve-embed     Run OpenAI-compatible /v1/embeddings server"
	@echo "  make test-chat       Smoke-test chat server"
	@echo "  make chat            Open tiny terminal chat client"
	@echo "  make test-embed      Smoke-test embedding server"
	@echo "  make embed           Open tiny terminal embedding client"
	@echo "  make clean           Delete disposable build/tool/Unit trees"
	@echo "  make clean-models    Delete local models"
	@echo ""
	@echo "Override examples:"
	@echo "  make serve-chat CHAT_MODEL=./models/my-chat.gguf"
	@echo "  make serve-chat CHAT_HF_REPO=ggml-org/Qwen3.6-27B-GGUF:Q8_0"
	@echo "  make model-chat CHAT_MODEL_URL=https://... CHAT_MODEL_NAME=my-chat.gguf"

.PHONY: models model-chat model-embed
models: model-chat model-embed
model-chat: $(CHAT_MODEL)
model-embed: $(EMBED_MODEL)

$(MODELS_DIR)/.dir:
	mkdir -p "$(MODELS_DIR)"
	@touch "$@"

$(CHAT_MODEL): | $(MODELS_DIR)/.dir
	@echo "Downloading chat model: $(CHAT_MODEL_NAME)"
	curl -L --fail --continue-at - --output "$@.tmp" "$(CHAT_MODEL_URL)"
	mv "$@.tmp" "$@"

$(EMBED_MODEL): | $(MODELS_DIR)/.dir
	@echo "Downloading embedding model: $(EMBED_MODEL_NAME)"
	curl -L --fail --continue-at - --output "$@.tmp" "$(EMBED_MODEL_URL)"
	mv "$@.tmp" "$@"

.PHONY: serve-chat serve-qwen36-27b
serve-chat: $(if $(CHAT_HF_REPO),,$(CHAT_MODEL))
	llama-server \
		$(if $(CHAT_HF_REPO),-hf "$(CHAT_HF_REPO)",-m "$(CHAT_MODEL)") \
		--host "$(CHAT_HOST)" \
		--port "$(CHAT_PORT)" \
		--ctx-size "$(CHAT_CTX)" \
		--gpu-layers "$(CHAT_GPU_LAYERS)" \
		$(CHAT_EXTRA_ARGS)

serve-qwen36-27b:
	$(MAKE) serve-chat CHAT_CTX=262144 CHAT_HF_REPO="$(QWEN36_27B_HF_REPO)" CHAT_ALIAS="$(QWEN36_27B_HF_REPO)" CHAT_EXTRA_ARGS="--no-mmproj $(CHAT_EXTRA_ARGS)"

.PHONY: serve-embed
serve-embed: $(EMBED_MODEL)
	llama-server \
		-m "$(EMBED_MODEL)" \
		--host "$(EMBED_HOST)" \
		--port "$(EMBED_PORT)" \
		--embeddings \
		--pooling "$(EMBED_POOLING)" \
		--gpu-layers "$(EMBED_GPU_LAYERS)"

.PHONY: test-chat
test-chat:
	curl -sS "http://$(CHAT_HOST):$(CHAT_PORT)/v1/chat/completions" \
		-H "Content-Type: application/json" \
		-d '{"model":"$(CHAT_ALIAS)","messages":[{"role":"user","content":"Say hello from llama.cpp in one short sentence."}]}' \
		| jq

.PHONY: chat
chat:
	node scripts/chat.mjs \
		--base-url "http://$(CHAT_HOST):$(CHAT_PORT)/v1" \
		--model "$(CHAT_ALIAS)"

.PHONY: test-embed
test-embed:
	curl -sS "http://$(EMBED_HOST):$(EMBED_PORT)/v1/embeddings" \
		-H "Content-Type: application/json" \
		-d '{"model":"$(EMBED_ALIAS)","input":"The player can double jump after collecting boots."}' \
		| jq '{model: .model, embedding_dimensions: (.data[0].embedding | length)}'

.PHONY: embed
embed:
	node scripts/embed.mjs \
		--base-url "http://$(EMBED_HOST):$(EMBED_PORT)/v1" \
		--model "$(EMBED_ALIAS)"

.PHONY: clean-models
clean-models:
	rm -rf "$(MODELS_DIR)"

.PHONY: clean
clean:
	node scripts/clean.mjs

.PHONY: test-clean
test-clean:
	node --test test/clean.test.mjs
