{
  description = "TTTC Light JS - Development environment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-24.11";
    nixpkgs-unstable.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, nixpkgs-unstable, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs {
          inherit system;
        };

        # Get Node.js 25 from unstable
        pkgs-unstable = import nixpkgs-unstable {
          inherit system;
        };

        # Use Node 25 from unstable, pnpm from stable
        nodejs = pkgs-unstable.nodejs_25 or pkgs-unstable.nodejs-slim_25 or pkgs-unstable.nodejs_latest;
      in
      {
        devShells.default = pkgs.mkShell {
          buildInputs = [
            nodejs
            pkgs.nodePackages.pnpm
            pkgs.redis
            pkgs.git
          ];

          shellHook = ''
            echo "🚀 TTTC Light JS Development Environment"
            echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
            echo "Node.js version: $(node --version)"
            echo "pnpm version: $(pnpm --version)"
            echo "Redis version: $(redis-server --version | head -n1)"
            echo ""
            echo "Quick start:"
            echo "  pnpm install              # Install dependencies"
            echo "  pnpm dev                  # Start all services"
            echo "  pnpm build                # Build all packages"
            echo ""
            echo "Standalone server:"
            echo "  pnpm --filter=standalone-server run dev"
            echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
          '';
        };
      }
    );
}
