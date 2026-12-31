import { relative, resolve, dirname, sep } from "node:path";

const segments = (cwd, path) => relative(cwd, path).split(sep);

/** Every product stands alone, and the factory knows none of them. */
const productBoundary = {
  create(context) {
    const own = segments(context.cwd, context.filename);
    const visit = (node) => {
      const target = node.source?.value;
      if (typeof target !== "string" || !target.startsWith(".")) return;
      const other = segments(context.cwd, resolve(dirname(context.filename), target));
      const crosses = own[0] === "products" ? other[0] !== "products" || other[1] !== own[1] : other[0] === "products";
      if (crosses) {
        context.report({ node, message: `"${target}" crosses a product boundary. Copy the code or publish a package.` });
      }
    };
    return {
      ImportDeclaration: visit, ImportExpression: visit, ExportNamedDeclaration: visit, ExportAllDeclaration: visit,
    };
  },
};

/** A skipped test looks green. */
const everyTestRuns = {
  create(context) {
    return {
      CallExpression(node) {
        let callee = node.callee;
        while (callee.type === "MemberExpression" && !callee.computed) {
          const base = callee.object;
          const name = callee.property.name;
          const root = base.type === "Identifier" ? base.name : base.property?.name;
          if (["only", "skip", "todo", "fixme"].includes(name) && ["test", "it", "describe", "suite", "t"].includes(root)) {
            context.report({ node, message: `.${name}() stops tests from running. Fix the test or delete it.` });
            return;
          }
          callee = base;
        }
      },
    };
  },
};

export default {
  meta: { name: "factory" },
  rules: { "product-boundary": productBoundary, "every-test-runs": everyTestRuns },
};
