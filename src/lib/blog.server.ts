import '@tanstack/react-start/server-only'
import { env } from 'void/env'

import { Octokit } from '@octokit/rest'
import { Effect } from 'effect'
import { parseDocument } from 'yaml'
import { z } from 'zod'

import { normalizePostAssetPath, resolvePostAsset } from '#/lib/blog'
import type { BlogAsset, BlogAuthor, BlogPost, PostMetadata } from '#/lib/blog'
import {
	createBlogCache,
	immutableTtlSeconds,
	publicationTtlSeconds,
	workerBlogCacheStore,
} from '#/lib/blog-cache.server'
import type { BlogCacheStore } from '#/lib/blog-cache.server'

const repository = {
	owner: 'mrboxs',
	repo: 'written-by-boxs',
	headers: { 'X-GitHub-Api-Version': '2022-11-28' },
} as const
const branch = 'main'
const postReadConcurrency = 4
const maxBlobBytes = 5 * 1024 * 1024
const imageTypes: Readonly<Record<string, string>> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml',
}

function assetContentType(path: string): string | undefined {
	const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? ''
	return Object.hasOwn(imageTypes, extension)
		? imageTypes[extension]
		: undefined
}
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const shaSchema = z.string().regex(/^[a-f0-9]{40}$/)
const textSchema = z.string().refine((value) => value.trim().length > 0)
const frontmatterSchema = z.object({
	title: textSchema,
	slug: slugSchema,
	description: textSchema,
	publishedAt: z.iso.date(),
	tags: z.array(textSchema),
	draft: z.boolean(),
	author: slugSchema,
	cover: z.object({ src: textSchema, alt: textSchema }),
})
const authorSchema = z.object({
	name: textSchema,
	url: z.url({ protocol: /^https?$/ }).refine((value) => {
		const url = new URL(value)
		return !url.username && !url.password
	}),
	bio: textSchema.optional(),
})
const commitSchema = z.object({
	sha: shaSchema,
	commit: z.object({ tree: z.object({ sha: shaSchema }) }),
})
const treeSchema = z.object({
	truncated: z.literal(false),
	tree: z.array(
		z.object({
			path: z.string(),
			mode: z.string(),
			type: z.enum(['blob', 'tree', 'commit']),
			sha: shaSchema,
			size: z.number().int().nonnegative().optional(),
		})
	),
})
const blobSchema = z.object({
	encoding: z.literal('base64'),
	content: z.string(),
})
const etagSchema = z.string().regex(/^(?:W\/)?"[\x21\x23-\x7E]{1,200}"$/)
const snapshotSchema = z
	.object({
		commit: commitSchema,
		tree: treeSchema,
		etag: etagSchema.optional(),
	})
	.refine(
		({ tree }) =>
			new Set(tree.tree.map((entry) => entry.path)).size === tree.tree.length
	)
const parsedPostSchema = z.object({
	metadata: frontmatterSchema,
	body: z.string(),
})
const imageBlobSchema = blobSchema.extend({
	content: z
		.string()
		.max(Math.ceil(maxBlobBytes / 3) * 4)
		.regex(/^[A-Za-z0-9+/]*={0,2}$/)
		.refine(
			(value) =>
				value.length % 4 === 0 &&
				(value.length / 4) * 3 -
					(value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0) <=
					maxBlobBytes
		),
})
const githubErrorSchema = z.object({
	status: z.number().optional(),
	response: z
		.object({
			headers: z.object({
				'x-ratelimit-remaining': z.string().optional(),
				'retry-after': z.string().optional(),
			}),
			data: z.unknown().optional(),
		})
		.optional(),
})
const githubMessageSchema = z.object({ message: z.string() })

export class PostNotFoundError extends Error {
	readonly code = 'POST_NOT_FOUND'
	constructor() {
		super('Post not found')
		this.name = 'PostNotFoundError'
	}
}

export class AssetNotFoundError extends Error {
	readonly code = 'BLOG_ASSET_NOT_FOUND'
	constructor() {
		super('Asset not found')
		this.name = 'AssetNotFoundError'
	}
}

export class BlogAssetTooLargeError extends Error {
	readonly code = 'BLOG_ASSET_TOO_LARGE'
	constructor() {
		super('Blog asset exceeds the 5 MiB limit')
		this.name = 'BlogAssetTooLargeError'
	}
}

export class InvalidBlogContentError extends Error {
	readonly code = 'INVALID_BLOG_CONTENT'
	constructor(
		readonly path: string,
		readonly field: string
	) {
		super(`Invalid blog content: ${path} (${field})`)
		this.name = 'InvalidBlogContentError'
	}
}

export class BlogSourceError extends Error {
	readonly code = 'BLOG_SOURCE_ERROR'
	constructor(
		readonly kind:
			| 'configuration'
			| 'access'
			| 'rate-limit'
			| 'network'
			| 'upstream'
			| 'invalid-response',
		readonly status?: number
	) {
		super(`Blog source unavailable: ${kind}`)
		this.name = 'BlogSourceError'
	}
}

function classifyGitHubError(error: unknown): BlogSourceError {
	// Octokit errors contain request headers. Never retain or propagate them.
	const parsed = githubErrorSchema.safeParse(error)
	const { status, response } = parsed.success ? parsed.data : {}
	const message = githubMessageSchema.safeParse(response?.data)
	if (
		status === 429 ||
		(status === 403 &&
			(response?.headers['x-ratelimit-remaining'] === '0' ||
				response?.headers['retry-after'] !== undefined ||
				(message.success && /rate limit/i.test(message.data.message))))
	) {
		return new BlogSourceError('rate-limit', status)
	}
	if (status === 401 || status === 403 || status === 404) {
		return new BlogSourceError('access', status)
	}
	return new BlogSourceError(response ? 'upstream' : 'network', status)
}

function githubRequest<T>(
	request: (signal: AbortSignal) => Promise<{ data: T }>
) {
	return Effect.tryPromise({
		try: async (signal) => (await request(signal)).data,
		catch: classifyGitHubError,
	}).pipe(
		Effect.timeoutOrElse({
			duration: '10 seconds',
			orElse: () => Effect.fail(new BlogSourceError('network')),
		})
	)
}

const sourceData = Effect.fnUntraced(function* <T>(
	schema: z.ZodType<T>,
	data: unknown
) {
	const result = schema.safeParse(data)
	if (!result.success) {
		return yield* Effect.fail(new BlogSourceError('invalid-response'))
	}
	return result.data
})

const contentData = Effect.fnUntraced(function* <T>(
	schema: z.ZodType<T>,
	data: unknown,
	path: string,
	field: string
) {
	const result = schema.safeParse(data)
	if (!result.success) {
		return yield* Effect.fail(new InvalidBlogContentError(path, field))
	}
	return result.data
})

const parsePost = Effect.fnUntraced(function* (source: string, slug: string) {
	const path = `posts/${slug}/index.md`
	// Match only the leading block; body delimiters and fenced YAML stay intact.
	const match = /^\uFEFF?---[\t ]*\r?\n([\s\S]*?)^---[\t ]*(?:\r?\n|$)/m.exec(
		source
	)
	if (match?.index !== 0) {
		return yield* Effect.fail(new InvalidBlogContentError(path, 'frontmatter'))
	}
	const data = yield* Effect.try({
		try: () => {
			const document = parseDocument(match[1], { schema: 'core' })
			if (document.errors.length > 0 || document.warnings.length > 0) {
				throw new Error('Invalid YAML')
			}
			return document.toJS({ maxAliasCount: 0 }) as unknown
		},
		catch: () => new InvalidBlogContentError(path, 'frontmatter'),
	})
	const metadata = yield* contentData(frontmatterSchema, data, path, 'metadata')
	if (metadata.slug !== slug) {
		return yield* Effect.fail(
			new InvalidBlogContentError(path, 'slug must match folder')
		)
	}
	return { metadata, body: source.slice(match[0].length) }
})

const memoize = Effect.fnUntraced(function* <K, A, E>(
	entries: Map<K, Effect.Effect<A, E>>,
	key: K,
	load: Effect.Effect<A, E>
) {
	let entry = entries.get(key)
	if (!entry) {
		// A shared load is interrupted when its last reader leaves.
		const candidate = yield* Effect.cached(load)
		entry = entries.get(key) ?? candidate
		entries.set(key, entry)
	}
	return yield* entry
})

/** Dependency injection is for server tests; repository coordinates stay fixed. */
export function createBlogContentService(
	client: Octokit,
	options: { cache?: BlogCacheStore; now?: () => number } = {}
) {
	const cached = createBlogCache(options.cache, options.now)
	const snapshot = Effect.fnUntraced(function* () {
		const { commit, tree } = yield* cached(
			`publication/${branch}`,
			publicationTtlSeconds,
			snapshotSchema,
			Effect.fnUntraced(function* (previous) {
				const response = yield* githubRequest<{
					commit: unknown
					etag?: string
				}>(async (signal) => {
					try {
						const result = await client.repos.getCommit({
							...repository,
							headers: {
								...repository.headers,
								...(previous?.etag ? { 'If-None-Match': previous.etag } : {}),
							},
							ref: branch,
							request: { signal },
						})
						return { data: { commit: result.data, etag: result.headers.etag } }
					} catch (error) {
						const parsed = githubErrorSchema.safeParse(error)
						if (
							previous?.etag &&
							parsed.success &&
							parsed.data.status === 304
						) {
							return { data: { commit: previous.commit, etag: previous.etag } }
						}
						throw error
					}
				})
				const revision = yield* sourceData(commitSchema, response.commit)
				const inventory =
					previous?.commit.commit.tree.sha === revision.commit.tree.sha
						? previous.tree
						: yield* githubRequest((signal) =>
								client.git.getTree({
									...repository,
									tree_sha: revision.commit.tree.sha,
									recursive: '1',
									request: { signal },
								})
							)
				const etag = etagSchema.safeParse(response.etag)
				return yield* sourceData(snapshotSchema, {
					commit: revision,
					tree: inventory,
					...(etag.success ? { etag: etag.data } : {}),
				})
			}),
			{ revalidate: true }
		)
		const files = new Map(tree.tree.map((entry) => [entry.path, entry]))
		// These maps live for one operation, never across requests or commits.
		const blobs = new Map<
			string,
			Effect.Effect<
				Uint8Array<ArrayBuffer>,
				BlogSourceError | BlogAssetTooLargeError
			>
		>()
		const authors = new Map<
			string,
			Effect.Effect<
				BlogAuthor,
				BlogSourceError | BlogAssetTooLargeError | InvalidBlogContentError
			>
		>()

		const regularFile = Effect.fnUntraced(function* (path: string) {
			const entry = files.get(path)
			if (
				entry?.type !== 'blob' ||
				!['100644', '100755'].includes(entry.mode)
			) {
				return yield* Effect.fail(
					new InvalidBlogContentError(path, 'missing regular file')
				)
			}
			if (entry.size !== undefined && entry.size > maxBlobBytes) {
				return yield* Effect.fail(new BlogAssetTooLargeError())
			}
			return entry
		})

		const readBytes = Effect.fnUntraced(function* (
			path: string,
			image = false
		) {
			const entry = yield* regularFile(path)
			const loadBlob = Effect.gen(function* () {
				const data = yield* githubRequest((signal) =>
					client.git.getBlob({
						...repository,
						file_sha: entry.sha,
						request: { signal },
					})
				)
				const blob = yield* sourceData(blobSchema, data)
				blob.content = blob.content.replace(/\s/g, '')
				// Bound decoded allocation even if tree size is missing or inaccurate.
				if (blob.content.length > Math.ceil(maxBlobBytes / 3) * 4) {
					return yield* Effect.fail(new BlogAssetTooLargeError())
				}
				const binary = yield* Effect.try({
					try: () => atob(blob.content),
					catch: () => new BlogSourceError('invalid-response'),
				})
				if (binary.length > maxBlobBytes) {
					return yield* Effect.fail(new BlogAssetTooLargeError())
				}
				return blob
			})
			// Only an image that passed the publication + membership gate uses blob caching.
			const blob = image
				? cached(
						`image/${entry.sha}`,
						immutableTtlSeconds,
						imageBlobSchema,
						() =>
							Effect.flatMap(loadBlob, (data) =>
								sourceData(imageBlobSchema, data)
							)
					)
				: loadBlob
			return yield* memoize(
				blobs,
				entry.sha,
				Effect.map(blob, (data) =>
					Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0))
				)
			)
		})

		const readText = Effect.fnUntraced(function* (path: string) {
			const bytes = yield* readBytes(path)
			return yield* Effect.try({
				try: () => new TextDecoder('utf-8', { fatal: true }).decode(bytes),
				catch: () => new BlogSourceError('invalid-response'),
			})
		})

		const readAuthor = Effect.fnUntraced(function* (id: string) {
			const path = `authors/${id}.json`
			const entry = yield* regularFile(path)
			const author = cached(
				`author/${entry.sha}`,
				immutableTtlSeconds,
				authorSchema,
				Effect.fnUntraced(function* () {
					const source = yield* readText(path)
					const data = yield* Effect.try({
						try: () => JSON.parse(source) as unknown,
						catch: () => new InvalidBlogContentError(path, 'JSON'),
					})
					return yield* contentData(authorSchema, data, path, 'author')
				})
			)
			return yield* memoize(
				authors,
				id,
				Effect.map(author, (data) => ({ id, ...data }))
			)
		})

		const readPost = Effect.fnUntraced(function* (slug: string) {
			const path = `posts/${slug}/index.md`
			const articleFile = yield* regularFile(path)
			const prefix = `posts/${slug}/`
			const assets: Record<string, BlogAsset> = Object.fromEntries(
				tree.tree
					.filter(
						(entry) =>
							entry.path.startsWith(prefix) &&
							entry.path !== `${prefix}index.md` &&
							entry.type === 'blob' &&
							['100644', '100755'].includes(entry.mode)
					)
					.map((entry) => [
						entry.path.slice(prefix.length),
						{ commit: commit.sha, path: entry.path },
					])
			)
			function coverFor(metadata: z.infer<typeof frontmatterSchema>) {
				const cover = resolvePostAsset({ assets }, metadata.cover.src)
				if (!cover || !assetContentType(cover.path)) {
					return Effect.fail(new InvalidBlogContentError(path, 'cover.src'))
				}
				return Effect.succeed(cover)
			}
			const { metadata, body } = yield* cached(
				`post/${commit.sha}/${slug}/${articleFile.sha}`,
				immutableTtlSeconds,
				parsedPostSchema.refine((post) => post.metadata.slug === slug),
				Effect.fnUntraced(function* () {
					const source = yield* readText(path)
					const parsed = yield* parsePost(source, slug)
					if (!parsed.metadata.draft) {
						yield* coverFor(parsed.metadata)
						yield* readAuthor(parsed.metadata.author)
					}
					return parsed
				})
			)
			if (metadata.draft) return undefined
			return {
				title: metadata.title,
				slug,
				description: metadata.description,
				publishedAt: metadata.publishedAt,
				tags: metadata.tags,
				author: yield* readAuthor(metadata.author),
				cover: { src: yield* coverFor(metadata), alt: metadata.cover.alt },
				body,
				assets,
			} satisfies BlogPost
		})
		return { files, readPost, readBytes, revision: commit.sha }
	})

	const readPostAsset = Effect.fnUntraced(function* (
		slug: string,
		reference: string
	) {
		const path = normalizePostAssetPath(reference)
		const contentType = path ? assetContentType(path) : undefined
		if (!slugSchema.safeParse(slug).success || !path || !contentType) {
			return yield* Effect.fail(new AssetNotFoundError())
		}
		const { files, readPost, readBytes } = yield* snapshot()
		if (!files.has(`posts/${slug}/index.md`)) {
			return yield* Effect.fail(new AssetNotFoundError())
		}
		const post = yield* readPost(slug)
		const asset = post ? resolvePostAsset(post, path) : undefined
		if (!asset) return yield* Effect.fail(new AssetNotFoundError())
		return { bytes: yield* readBytes(asset.path, true), contentType }
	})

	const readPostList = Effect.fnUntraced(function* () {
		const { files, readPost } = yield* snapshot()
		const slugs: Array<string> = []
		for (const path of files.keys()) {
			const match = /^posts\/([^/]+)\/index\.md$/.exec(path)
			if (match) {
				slugs.push(
					yield* contentData(slugSchema, match[1], path, 'folder slug')
				)
			}
		}
		const posts = yield* Effect.forEach(slugs, readPost, {
			concurrency: postReadConcurrency,
		})
		const metadata = posts
			.filter((post) => post !== undefined)
			.map(({ body: _body, assets: _assets, ...postMetadata }) => postMetadata)
		metadata.sort(
			(a, b) =>
				b.publishedAt.localeCompare(a.publishedAt) ||
				a.slug.localeCompare(b.slug)
		)
		return metadata
	})

	const readPublicPost = Effect.fnUntraced(function* (slug: string) {
		if (!slugSchema.safeParse(slug).success) {
			return yield* Effect.fail(new PostNotFoundError())
		}
		const { files, readPost } = yield* snapshot()
		if (!files.has(`posts/${slug}/index.md`)) {
			return yield* Effect.fail(new PostNotFoundError())
		}
		const post = yield* readPost(slug)
		if (!post) return yield* Effect.fail(new PostNotFoundError())
		return post
	})

	return {
		getRevision(signal?: AbortSignal): Promise<string> {
			return Effect.runPromise(
				Effect.map(snapshot(), ({ revision }) => revision),
				{ signal }
			)
		},
		getPostAsset(slug: string, reference: string, signal?: AbortSignal) {
			return Effect.runPromise(readPostAsset(slug, reference), { signal })
		},
		listPosts(signal?: AbortSignal): Promise<Array<PostMetadata>> {
			return Effect.runPromise(readPostList(), { signal })
		},
		getPostBySlug(slug: string, signal?: AbortSignal): Promise<BlogPost> {
			return Effect.runPromise(readPublicPost(slug), { signal })
		},
	}
}

function configuredService() {
	// Void supplies Worker secrets at request time, not module evaluation time.
	const token = env.GITHUB_BLOG_TOKEN
	if (!token?.trim()) throw new BlogSourceError('configuration')
	return createBlogContentService(
		new Octokit({
			auth: token,
			userAgent: 'mrboxs-blog',
			log: {
				debug: () => undefined,
				info: () => undefined,
				warn: () => undefined,
				error: () => undefined,
			},
		}),
		{ cache: workerBlogCacheStore }
	)
}

export async function listPosts(
	signal?: AbortSignal
): Promise<Array<PostMetadata>> {
	return configuredService().listPosts(signal)
}

export async function getBlogRevision(signal?: AbortSignal): Promise<string> {
	return configuredService().getRevision(signal)
}

export async function getPostBySlug(
	slug: string,
	signal?: AbortSignal
): Promise<BlogPost> {
	if (!slugSchema.safeParse(slug).success) throw new PostNotFoundError()
	return configuredService().getPostBySlug(slug, signal)
}

export async function getPostAsset(
	slug: string,
	reference: string,
	signal?: AbortSignal
) {
	// Validate before resolving credentials as well as at the injected service boundary.
	const path = normalizePostAssetPath(reference)
	if (!slugSchema.safeParse(slug).success || !path || !assetContentType(path)) {
		throw new AssetNotFoundError()
	}
	return configuredService().getPostAsset(slug, path, signal)
}
