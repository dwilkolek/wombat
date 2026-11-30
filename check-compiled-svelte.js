import { glob, readFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import { loadConfig } from '@sveltejs/load-config';
import { Linter } from 'eslint';
import globals from 'globals';
import { compile, preprocess } from 'svelte/compiler';

const loaded = await loadConfig('.', { traverse: false });
if (!loaded?.config) {
	throw loaded?.error ?? new Error('Could not load the Svelte configuration.');
}
const { config } = loaded;

const linter = new Linter();
const lintConfig = {
	languageOptions: { globals: globals.browser },
	rules: { 'no-undef': 'error' }
};

for await (const filename of glob('src/**/*.svelte')) {
	const source = await readFile(filename, 'utf8');
	const { code, map } = await preprocess(source, config.preprocess ?? [], { filename });
	const { js } = compile(code, {
		...config.compilerOptions,
		filename,
		generate: 'client',
		sourcemap: map
	});

	// Preprocessing can remove bindings that were in scope in the source.
	const messages = linter.verify(js.code, lintConfig);
	if (messages.length === 0) continue;

	const sourceMap = new SourceMap(JSON.parse(js.map.toString()));
	for (const { line, column, message } of messages) {
		const { originalLine, originalColumn } = sourceMap.findEntry(line - 1, column - 1);
		const location =
			originalLine === undefined
				? filename
				: `${filename}:${originalLine + 1}:${originalColumn + 1}`;
		console.error(`${location} ${message}`);
	}
	process.exitCode = 1;
}
