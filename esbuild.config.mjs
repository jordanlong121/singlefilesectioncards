import esbuild from "esbuild";
import process from "process";
import { builtinModules } from "node:module";

const prod = process.argv[2] === "production";
// `npm run build:internal`: the features kept out of releases, built to its own ignored
// file so the committed main.js is always the public build.
const internal = process.argv.includes("internal");

const context = await esbuild.context({
	entryPoints: ["main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		// Obsidian ships these at runtime; bundling our own copy of @codemirror/state
		// would break the editor (CM6 facets require a single module instance).
		"@codemirror/autocomplete",
		"@codemirror/collab",
		"@codemirror/commands",
		"@codemirror/language",
		"@codemirror/lint",
		"@codemirror/search",
		"@codemirror/state",
		"@codemirror/view",
		"@lezer/common",
		"@lezer/highlight",
		"@lezer/lr",
		...builtinModules,
		...builtinModules.map((m) => `node:${m}`),
	],
	format: "cjs",
	target: "es2020", // Obsidian 1.13+ runs on engines well past this; 2018 cost 13 KB of downleveling
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	outfile: internal ? "internal/main.js" : "main.js",
	define: { INTERNAL_BUILD: String(internal) },
	minify: prod,
});

if (prod) {
	await context.rebuild();
	process.exit(0);
} else {
	await context.watch();
}
