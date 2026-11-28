import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = path.resolve(process.cwd(), "src");

function resolveTsFile(absBase) {
  if (fs.existsSync(absBase) && fs.statSync(absBase).isFile()) {
    return pathToFileURL(absBase).href;
  }
  if (fs.existsSync(`${absBase}.ts`)) {
    return pathToFileURL(`${absBase}.ts`).href;
  }
  if (fs.existsSync(path.join(absBase, "index.ts"))) {
    return pathToFileURL(path.join(absBase, "index.ts")).href;
  }
  return null;
}

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.resolve(srcRoot, specifier.slice(2));
      const resolvedUrl = resolveTsFile(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://") &&
      !context.parentURL.includes("node_modules")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      const resolvedUrl = resolveTsFile(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },
});
