{
  description = "Local llama.cpp model runners";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { nixpkgs, flake-utils, ... }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs {
          inherit system;
          config.allowUnfree = true;
        };

        llama = pkgs.llama-cpp.override {
          metalSupport = pkgs.stdenv.isDarwin;
        };
      in {
        devShells.default = pkgs.mkShell {
          packages = [
            llama
            pkgs.curl
            pkgs.gnumake
            pkgs.jq
            pkgs.nodejs_24
            pkgs.sqlite
          ];

          shellHook = ''
            export LLAMA_MODELS_DIR="''${LLAMA_MODELS_DIR:-$PWD/models}"
            echo "llama.cpp dev shell"
            echo "  llama-server: $(command -v llama-server)"
            echo "  models:       $LLAMA_MODELS_DIR"
            echo ""
            echo "Try:"
            echo "  make models"
            echo "  make serve-chat"
            echo "  make test-chat"
          '';
        };
      });
}
