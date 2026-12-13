/**
 * Side-effect-free modules. Every package declares `sideEffects: false`, so a bundler may drop any
 * module whose exports go unused; that is only safe if no module does work when it is imported.
 * Behaviors and renderers are registered explicitly by the host, never by an import.
 *
 * @remarks
 * Two checks. Statically, the top level of every source module may hold only imports, exports,
 * declarations and side-effect-free initializers: no expression statements, assignments, top-level
 * await or references to host globals. Class static blocks may only pin an error class's name with
 * `defineErrorName(this, '…')`. Dynamically, importing every entry leaves `globalThis` unchanged.
 */

import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { exportTargets, manifestOf, packageDirectories, PUBLISHED_PACKAGES, REPO_ROOT, sourceFiles } from './support/repoFiles.js';

const HOST_GLOBALS: ReadonlySet<string> = new Set(['document', 'globalThis', 'history', 'localStorage', 'location', 'navigator', 'self', 'sessionStorage', 'window']);

const isDeferred = (node: ts.Node): boolean =>
	ts.isArrowFunction(node)
	|| ts.isFunctionExpression(node)
	|| ts.isFunctionDeclaration(node)
	|| ts.isMethodDeclaration(node)
	|| ts.isGetAccessorDeclaration(node)
	|| ts.isSetAccessorDeclaration(node)
	|| ts.isConstructorDeclaration(node)
	|| ts.isPropertyDeclaration(node);

/** The first effect found in `root`, skipping bodies that run later. */
function effectIn(root: ts.Node): string | undefined {
	let effect: string | undefined;
	const visit = (node: ts.Node): void => {
		if (effect !== undefined || isDeferred(node)) {
			return;
		}
		if (ts.isAwaitExpression(node)) {
			effect = 'top-level await';
		} else if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
			effect = 'assignment';
		} else if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) {
			effect = 'increment or decrement';
		} else if (ts.isDeleteExpression(node)) {
			effect = 'delete';
		} else if (ts.isIdentifier(node) && HOST_GLOBALS.has(node.text) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)) {
			effect = `host global \`${node.text}\``;
		} else {
			ts.forEachChild(node, visit);
		}
	};

	visit(root);

	return effect;
}

/** A class static block that only pins the class name: `defineErrorName(this, 'Name')`. */
const isNamePin = (block: ts.ClassStaticBlockDeclaration): boolean => {
	const [statement, ...rest] = block.body.statements;

	return rest.length === 0
		&& statement !== undefined
		&& ts.isExpressionStatement(statement)
		&& ts.isCallExpression(statement.expression)
		&& statement.expression.expression.getText() === 'defineErrorName'
		&& statement.expression.arguments[0]?.kind === ts.SyntaxKind.ThisKeyword
		&& statement.expression.arguments[1] !== undefined
		&& ts.isStringLiteral(statement.expression.arguments[1]);
};

/** Every top-level effect in a module's source, as `line: description`. */
function topLevelEffects(path: string, text: string = readFileSync(path, 'utf8')): readonly string[] {
	const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	const effects: string[] = [];
	const report = (node: ts.Node, what: string): void => {
		effects.push(`${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)}: ${what}`);
	};

	for (const statement of source.statements) {
		if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isFunctionDeclaration(statement)) {
			continue;
		}
		if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				const effect = declaration.initializer === undefined ? undefined : effectIn(declaration.initializer);

				if (effect !== undefined) {
					report(declaration, effect);
				}
			}
		} else if (ts.isClassDeclaration(statement)) {
			for (const member of statement.members) {
				if (ts.isClassStaticBlockDeclaration(member) && !isNamePin(member)) {
					report(member, 'class static block');
				}
			}
			for (const type of statement.heritageClauses?.flatMap((clause) => clause.types) ?? []) {
				const effect = effectIn(type.expression);

				if (effect !== undefined) {
					report(type, effect);
				}
			}
		} else {
			report(statement, `top-level ${ts.SyntaxKind[statement.kind]}`);
		}
	}

	return effects;
}

describe('the top-level effect classifier', () => {
	it.each([
		['an expression statement', "console.log('loaded');"],
		['an assignment in an initializer', 'let a = 0; export const b = (a = 1);'],
		['a top-level await', 'declare function init(): Promise<number>; export const ready = await init();'],
		['a host global', 'export const width = window.innerWidth;'],
		['an arbitrary static block', 'class A { static { registry.push(1); } }'],
	])('flags %s', (_label, text) => {
		expect(topLevelEffects('sample.ts', text).length).toBeGreaterThan(0);
	});

	it.each([
		['declarations and frozen constants', 'export const A = Object.freeze([1, 2]); export function f() { return window; } export type T = 1;'],
		['a name-pinning static block', "class E extends Error { static { defineErrorName(this, 'E'); } }"],
		['deferred effects inside functions', 'export const run = () => { globalThis.x = 1; };'],
	])('allows %s', (_label, text) => {
		expect(topLevelEffects('sample.ts', text)).toEqual([]);
	});
});

describe('sideEffects declarations', () => {
	it.each(packageDirectories())('%s declares sideEffects: false', (name) => {
		expect(manifestOf(name).sideEffects).toBe(false);
	});
});

describe('modules of side-effect-free packages', () => {
	const files = PUBLISHED_PACKAGES.flatMap((name) => sourceFiles(resolve(REPO_ROOT, 'packages', name, 'src')));

	it('finds the source modules', () => {
		expect(files.length).toBeGreaterThan(10);
	});

	it.each(files.map((path) => [relative(REPO_ROOT, path), path] as const))('%s has no top-level effects', (_label, path) => {
		expect(topLevelEffects(path)).toEqual([]);
	});

	it('importing every published entry leaves globalThis unchanged', async () => {
		const before = new Set(Reflect.ownKeys(globalThis));

		for (const name of PUBLISHED_PACKAGES) {
			for (const value of Object.values(manifestOf(name).exports ?? {})) {
				for (const target of exportTargets(value)) {
					await import(pathToFileURL(resolve(REPO_ROOT, 'packages', name, target)).href);
				}
			}
		}
		expect(Reflect.ownKeys(globalThis).filter((key) => !before.has(key))).toEqual([]);
	});
});
