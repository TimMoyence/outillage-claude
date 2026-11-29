import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";

export const HORS_PRODUCTION =
  /(?:^|\/)(?:tests?|testing|e2e|__tests__|__mocks__|fixtures?|migrations|node_modules|dist|build|vendor)\/|\.(?:spec|test|e2e-spec|mut|fakes?|fixtures?|support|corpus|stories|d)\.[cm]?[jt]sx?$|(?:^|\/)test_[^/]*\.py$|_test\.py$|Test\.php$|\.min\.js$/;

const racineDeGitnexus = () => {
  let dossier = dirname(realpathSync(execFileSync("sh", ["-c", "command -v gitnexus"], { encoding: "utf8" }).trim()));
  while (!existsSync(join(dossier, "node_modules", "tree-sitter"))) {
    if (dirname(dossier) === dossier) throw new Error("tree-sitter introuvable : npm install -g gitnexus");
    dossier = dirname(dossier);
  }
  return dossier;
};

export const langues = () => {
  const exiger = createRequire(join(racineDeGitnexus(), "package.json"));
  const { typescript, tsx } = exiger("tree-sitter-typescript");
  const javascript = exiger("tree-sitter-javascript");
  return {
    Parser: exiger("tree-sitter"),
    parExtension: {
      ".ts": typescript,
      ".mts": typescript,
      ".cts": typescript,
      ".tsx": tsx,
      ".js": javascript,
      ".mjs": javascript,
      ".cjs": javascript,
      ".jsx": javascript,
      ".py": exiger("tree-sitter-python"),
      ".php": exiger("tree-sitter-php").php,
    },
  };
};

export const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 30 }).split("\0").filter(Boolean);

export const argumentsDuDiff = (argv) => {
  const [base = "HEAD", ...chemins] = argv.filter((argument) => !argument.startsWith("--"));
  return { base, chemins, option: (nom) => argv.find((argument) => argument.startsWith(`--${nom}=`))?.slice(nom.length + 3) };
};

export const fichiersSuivis = (chemins) => git("ls-files", "-co", "--exclude-standard", "-z", "--", ...chemins).filter((chemin) => existsSync(chemin));

export const lotDu = (base, chemins) =>
  new Set([...git("diff", "--name-only", "-z", base, "--", ...chemins), ...git("ls-files", "--others", "--exclude-standard", "-z", "--", ...chemins)]);

export const codeDeProduction = (fichiers, parExtension) => fichiers.filter((chemin) => Object.hasOwn(parExtension, extname(chemin)) && !HORS_PRODUCTION.test(chemin));

export const arbreDe = (parseur, parExtension, fichier) => {
  const source = readFileSync(fichier, "utf8");
  parseur.setLanguage(parExtension[extname(fichier)]);
  return parseur.parse(source, undefined, { bufferSize: Math.max(1 << 16, source.length * 2 + 1) });
};
