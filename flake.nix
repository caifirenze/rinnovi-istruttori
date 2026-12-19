{
  description = "Disponibilità & rinnovi istruttori - ambiente di sviluppo";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [
            # stessa versione di Node usata dalla GitHub Action
            pkgs.nodejs_22
            # per rigenerare i file di prova in esempi/
            (pkgs.python3.withPackages (ps: [ ps.openpyxl ]))
          ];
          shellHook = ''
            echo "node $(node --version) · npm $(npm --version)"
            [ -d node_modules ] || echo "Prima volta? Esegui: npm ci"
          '';
        };
      });
    };
}
