import { defineConfig, lazyPlugins, type Plugin } from 'vite-plus'

import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import babel from '@rolldown/plugin-babel'
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'

import tailwindcss from '@tailwindcss/vite'

import { voidPlugin } from 'void'

import process from 'node:process'

import { recommended } from '@effect/tsgo/oxlint-presets'

import { vercelOgWorker } from './scripts/vercel-og'

const chunkSizeBudget: Plugin = {
	name: 'chunk-size-budget',
	apply: 'build',
	generateBundle: {
		order: 'post',
		handler(_options, bundle) {
			const encoder = new TextEncoder()
			for (const output of Object.values(bundle)) {
				if (output.type !== 'chunk') continue
				const bytes = encoder.encode(output.code).byteLength
				if (bytes > 500_000) {
					this.error(
						`${output.fileName} is ${(bytes / 1000).toFixed(2)} kB, exceeding the 500 kB chunk budget. Split its dependencies before rebuilding.`
					)
				}
			}
		},
	},
}

const ignorePatterns = [
	'**/node_modules/**',
	'**/dist/**',
	'**/dist-ssr/**',
	'**/build/**',
	'**/coverage/**',
	'**/.output/**',
	'**/.nitro/**',
	'**/.vinxi/**',
	'**/.tanstack/**',
	'**/.vite/**',
	'**/.wrangler/**',
	'**/.void/**',
	'**/.cloudflare/**',
	'**/.void-wrangler.jsonc',
	'**/*.tsbuildinfo',
	'**/routeTree.gen.ts',
]

const lintPlugins = [
	'typescript',
	'unicorn',
	'oxc',
	'react',
	'jsx-a11y',
	'import',
	'promise',
] as const

const config = defineConfig({
	staged: {
		'*': 'vp check --fix',
	},
	fmt: {
		ignorePatterns: [...ignorePatterns, 'src/typeset.css'],
		endOfLine: 'lf',
		semi: false,
		singleQuote: true,
		useTabs: true,
		tabWidth: 2,
		trailingComma: 'es5',
		printWidth: 80,
		sortPackageJson: {
			sortScripts: true,
		},
		sortImports: {
			newlinesBetween: true,
			customGroups: [
				{
					groupName: 'vite-plus',
					elementNamePattern: ['vite-plus', 'vite-plus/**'],
				},
				{ groupName: 'tanstack', elementNamePattern: ['@tanstack/**'] },
				{
					groupName: 'react',
					elementNamePattern: ['react', 'react/**', 'react-**', 'react-*/**'],
				},
				{
					groupName: 'vite-tooling',
					elementNamePattern: ['vite', 'vite/**', '@vitejs/**', '@rolldown/**'],
				},
				{
					groupName: 'tailwind',
					elementNamePattern: [
						'tailwindcss',
						'tailwindcss/**',
						'@tailwindcss/**',
					],
				},
				{ groupName: 'void', elementNamePattern: ['void', 'void/**'] },
				{ groupName: 'local-libs', elementNamePattern: ['#/**', '@/**'] },
			],
			groups: [
				'vite-plus',
				'tanstack',
				'react',
				'vite-tooling',
				'tailwind',
				'void',
				'builtin',
				'external',
				'local-libs',
				['internal', 'subpath'],
				['parent', 'sibling', 'index'],
				'style',
				'unknown',
			],
			internalPattern: ['#/', '@/'],
		},
		sortTailwindcss: {
			stylesheet: './src/styles.css',
			functions: ['clsx', 'cn', 'cva', 'tw'],
			preserveWhitespace: false,
			preserveDuplicates: false,
		},
	},
	lint: {
		ignorePatterns,
		env: {
			node: true,
		},
		categories: {
			correctness: 'error',
		},
		plugins: [...lintPlugins],
		jsPlugins: [
			{
				name: 'vite-plus',
				specifier: 'vite-plus/oxlint-plugin',
			},
			{
				name: 'react-hooks-js',
				specifier: 'eslint-plugin-react-hooks',
			},
			{
				name: 'eslint-tanstack-router',
				specifier: '@tanstack/eslint-plugin-router',
			},
			{
				name: 'eslint-tanstack-query',
				specifier: '@tanstack/eslint-plugin-query',
			},
		],
		extends: [recommended],
		rules: {
			// Vite+
			'vite-plus/prefer-vite-plus-imports': 'error',

			// TanStack Router and Query
			'eslint-tanstack-query/exhaustive-deps': 'error',
			'eslint-tanstack-query/infinite-query-property-order': 'error',
			'eslint-tanstack-query/mutation-property-order': 'error',
			'eslint-tanstack-query/no-rest-destructuring': 'error',
			'eslint-tanstack-query/no-unstable-deps': 'error',
			'eslint-tanstack-query/prefer-query-options': 'warn',
			'eslint-tanstack-query/stable-query-client': 'error',
			'eslint-tanstack-router/create-route-property-order': 'error',
			'eslint-tanstack-router/route-param-names': 'error',

			// React
			// Keep the JS plugin only for compiler checks not implemented natively.
			'react-hooks-js/config': 'error',
			'react-hooks-js/gating': 'error',
			'react/exhaustive-deps': 'warn',
			'react/jsx-fragments': ['error', 'syntax'],
			'react/jsx-max-depth': ['warn', { max: 8 }],
			'react/jsx-no-useless-fragment': ['warn', { allowExpressions: true }],
			'react/no-array-index-key': 'warn',
			'react/no-unknown-property': 'error',
			'react/rules-of-hooks': 'error',
			'react/set-state-in-effect': 'warn',
			'react/unsupported-syntax': 'error',

			// Accessibility
			'jsx-a11y/no-aria-hidden-on-focusable': 'error',
			'jsx-a11y/no-redundant-roles': 'error',

			// JavaScript
			'eslint/array-callback-return': 'error',
			'eslint/curly': ['error', 'multi-line'],
			'eslint/eqeqeq': ['error', 'always', { null: 'ignore' }],
			'eslint/no-array-constructor': 'error',
			'eslint/no-case-declarations': 'error',
			'eslint/no-console': ['warn', { allow: ['debug', 'warn', 'error'] }],
			'eslint/no-else-return': 'error',
			'eslint/no-empty-function': 'error',
			'eslint/no-fallthrough': 'error',
			'eslint/no-regex-spaces': 'error',
			'eslint/no-shadow': 'warn',
			'eslint/no-undef': 'error',
			'eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
			'eslint/no-var': 'error',
			'eslint/prefer-const': 'error',
			'eslint/prefer-object-spread': 'error',
			'eslint/prefer-rest-params': 'error',
			'eslint/prefer-spread': 'error',
			'eslint/yoda': 'warn',

			// Imports
			'import/first': 'error',
			'import/no-commonjs': 'error',
			'import/no-duplicates': 'error',

			// TypeScript
			'typescript/adjacent-overload-signatures': 'error',
			'typescript/array-type': [
				'error',
				{ default: 'generic', readonly: 'generic' },
			],
			'typescript/ban-ts-comment': [
				'error',
				{
					'ts-expect-error': 'allow-with-description',
					'ts-ignore': 'allow-with-description',
				},
			],
			'typescript/ban-tslint-comment': 'error',
			'typescript/class-literal-property-style': 'error',
			'typescript/consistent-generic-constructors': 'error',
			'typescript/consistent-indexed-object-style': ['error', 'record'],
			'typescript/consistent-type-assertions': 'error',
			'typescript/consistent-type-imports': [
				'error',
				{ prefer: 'type-imports' },
			],
			'typescript/dot-notation': 'error',
			'typescript/no-confusing-non-null-assertion': 'error',
			'typescript/no-deprecated': 'warn',
			'typescript/no-empty-object-type': 'error',
			'typescript/no-explicit-any': ['error', { ignoreRestArgs: true }],
			'typescript/no-inferrable-types': ['error', { ignoreParameters: true }],
			'typescript/no-misused-promises': 'error',
			'typescript/no-namespace': 'error',
			'typescript/no-require-imports': 'error',
			'typescript/no-unnecessary-condition': 'error',
			'typescript/no-unnecessary-type-assertion': 'error',
			'typescript/no-unnecessary-type-constraint': 'error',
			'typescript/no-unsafe-argument': 'error',
			'typescript/no-unsafe-assignment': 'error',
			'typescript/no-unsafe-call': 'error',
			'typescript/no-unsafe-enum-comparison': 'error',
			'typescript/no-unsafe-function-type': 'error',
			'typescript/no-unsafe-member-access': 'error',
			'typescript/no-unsafe-return': 'error',
			'typescript/non-nullable-type-assertion-style': 'error',
			'typescript/only-throw-error': 'error',
			'typescript/prefer-find': 'error',
			'typescript/prefer-for-of': 'warn',
			'typescript/prefer-function-type': 'error',
			'typescript/prefer-includes': 'error',
			'typescript/prefer-nullish-coalescing': 'error',
			'typescript/prefer-optional-chain': 'error',
			'typescript/prefer-promise-reject-errors': 'error',
			'typescript/prefer-regexp-exec': 'error',
			'typescript/prefer-string-starts-ends-with': 'error',
			'typescript/require-await': 'warn',
			'typescript/restrict-plus-operands': 'error',
			'typescript/switch-exhaustiveness-check': 'error',

			// Unicorn
			'unicorn/escape-case': 'warn',
			'unicorn/explicit-length-check': 'warn',
			'unicorn/no-array-reverse': 'warn',
			'unicorn/no-array-sort': 'warn',
			'unicorn/prefer-array-flat-map': 'error',
			'unicorn/switch-case-braces': ['error', 'avoid'],
			'unicorn/throw-new-error': 'error',
		},
		overrides: [
			{
				files: [
					'src/**/*.{js,jsx,ts,tsx,mjs,mts}',
					'tests/**/*.{js,jsx,ts,tsx,mjs,mts}',
				],
				env: {
					browser: true,
				},
			},
			{
				files: ['**/*.{ts,tsx,mts,cts}'],
				// These diagnostics are already covered by typeCheck for TypeScript.
				rules: {
					'eslint/constructor-super': 'off',
					'eslint/getter-return': 'off',
					'eslint/no-const-assign': 'off',
					'eslint/no-dupe-class-members': 'off',
					'eslint/no-dupe-keys': 'off',
					'eslint/no-func-assign': 'off',
					'eslint/no-import-assign': 'off',
					'eslint/no-new-native-nonconstructor': 'off',
					'eslint/no-obj-calls': 'off',
					'eslint/no-setter-return': 'off',
					'eslint/no-this-before-super': 'off',
					'eslint/no-undef': 'off',
					'eslint/no-unsafe-negation': 'off',
				},
			},
			{
				files: [
					'**/*.{test,spec}.{js,jsx,ts,tsx,mjs,mts}',
					'**/__tests__/**/*.{js,jsx,ts,tsx}',
				],
				plugins: [...lintPlugins, 'vitest'],
				rules: {
					'vitest/consistent-test-it': [
						'error',
						{
							fn: 'it',
						},
					],
					'vitest/no-focused-tests': 'error',
					'vitest/valid-expect': 'error',
					'vitest/valid-title': 'error',
				},
			},
			{
				files: [
					'*.config.{js,ts,mjs,mts,cjs,cts}',
					'scripts/**/*.{js,ts,mjs,mts,cjs,cts}',
				],
				rules: {
					'eslint/no-console': 'off',
				},
			},
		],
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
	resolve: { tsconfigPaths: true },
	test: {
		include: ['tests/**/*.{test,spec}.{js,jsx,ts,tsx,mjs,mts}'],
	},
	environments: {
		ssr: {
			build: {
				rolldownOptions: {
					output: {
						codeSplitting: {
							groups: [
								{
									name: 'ui-vendor',
									test: /node_modules[\\/](?:@base-ui|@floating-ui|motion|framer-motion|motion-dom|motion-utils)[\\/]/,
								},
								{
									name: 'data-vendor',
									test: /node_modules[\\/](?:@octokit|zod|yaml)[\\/]/,
								},
							],
						},
					},
				},
			},
		},
		client: {
			build: {
				rolldownOptions: {
					output: {
						codeSplitting: {
							// TanStack's virtual router imports app code as a dependency.
							includeDependenciesRecursively: false,
							groups: [
								{
									name: 'react-vendor',
									test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
								},
								{
									name: 'tanstack-vendor',
									test: /node_modules[\\/]@tanstack[\\/]/,
								},
								{
									name: 'base-ui-vendor',
									test: /node_modules[\\/]@base-ui[\\/]/,
								},
								{
									name: 'motion-vendor',
									test: /node_modules[\\/](?:motion|framer-motion|motion-dom|motion-utils)[\\/]/,
								},
							],
						},
					},
				},
			},
		},
	},
	plugins: lazyPlugins(() => {
		if ((process as NodeJS.Process).env.VITEST) return [viteReact()]

		return [
			devtools(),
			vercelOgWorker(),
			voidPlugin(),
			{
				name: 'tailwind-build-sourcemaps',
				apply: 'build',
				configResolved(resolved) {
					// Tailwind 4.3 reads this legacy flag even for production transforms.
					const devSourcemap = Object.values(resolved.environments).some(
						(environment) => environment.build.sourcemap
					)
					Object.assign(resolved.css, { devSourcemap })
				},
			},
			tailwindcss(),
			tanstackStart({
				router: {
					quoteStyle: 'double',
					semicolons: true,
				},
			}),
			viteReact(),
			babel({ presets: [reactCompilerPreset()] }),
			chunkSizeBudget,
		]
	}),
	run: {
		tasks: {
			build: {
				// Vite+ 1.5.1 otherwise fingerprints the agent's per-command ID.
				command: 'CODEX_TOOL_CALL_ID= vp build',
				cache: {
					env: [
						'VOID_*',
						'CLOUDFLARE_*',
						'APP_URL',
						'VITE_*',
						'!CLOUDFLARE_API_TOKEN',
					],
					// Generated runtime state must not invalidate the build cache.
					input: [
						'**/*',
						'.env',
						'.env.*',
						'!.git/**',
						...ignorePatterns.map((pattern) => `!${pattern}`),
					],
					output: [
						'dist/client/**',
						'dist/server/**',
						'.cloudflare/output/**',
						'.void-wrangler.jsonc',
						'.void/preview-deploy-config.json',
						'.void/tsconfig.json',
						'.void/*.d.ts',
						'src/routeTree.gen.ts',
					],
				},
			},
			check: {
				command: 'vp check',
				dependsOn: ['types'],
			},
			dev: {
				command: 'vp dev --port 3000',
				cache: false,
			},
			deploy: {
				command: 'vpx void deploy --platform cloudflare',
				cache: false,
			},
			format: {
				command: 'vp fmt',
				cache: false,
			},
			lint: {
				command: 'vp lint',
				dependsOn: ['types'],
			},
			preview: {
				command: 'vp preview',
				dependsOn: ['build'],
				cache: false,
			},
			test: {
				command: 'vp test',
				cache: false,
			},
			typecheck: {
				command: 'tsrs --noEmit --project tsconfig.json',
				dependsOn: ['types'],
				cache: {
					env: ['TSRS_*'],
					output: [],
				},
			},
			types: {
				command: 'vpx void prepare',
				cache: false,
			},
			verify: {
				// Build generates the route types needed by check and test.
				command: ['vp run build', 'vp run check', 'vp run test'],
			},
		},
	},
})

export default config
