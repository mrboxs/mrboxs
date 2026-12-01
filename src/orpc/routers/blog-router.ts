import { handlerGen } from '@orpc/effect'
import { Effect } from 'effect'

import {
	BlogSourceError,
	getBlogRevision,
	getPostBySlug,
	listPosts,
	PostNotFoundError,
} from '#/lib/blog.server'
import { publicProcedures } from '#/orpc/procedures'

function isRateLimit(error: unknown) {
	return error instanceof BlogSourceError && error.kind === 'rate-limit'
}

export const blogRouter = {
	revision: publicProcedures.blog.revision.handler(
		handlerGen(function* ({ errors }) {
			const revision = yield* Effect.tryPromise({
				try: (signal) => getBlogRevision(signal),
				catch: (error) =>
					isRateLimit(error)
						? errors.TOO_MANY_REQUESTS()
						: errors.INTERNAL_SERVER_ERROR(),
			})
			return { revision }
		})
	),

	list: publicProcedures.blog.list.handler(
		handlerGen(function* ({ errors }) {
			return yield* Effect.tryPromise({
				try: (signal) => listPosts(signal),
				catch: (error) =>
					isRateLimit(error)
						? errors.TOO_MANY_REQUESTS()
						: errors.INTERNAL_SERVER_ERROR(),
			})
		})
	),

	getBySlug: publicProcedures.blog.getBySlug.handler(
		handlerGen(function* ({ input, context, errors }) {
			context.log?.set({ blog: { slug: input.params.slug } })
			return yield* Effect.tryPromise({
				try: async (signal) => {
					const post = await getPostBySlug(input.params.slug, signal)
					const prepared = await import('#/lib/markdown-prepare.server').then(
						({ prepareMarkdown }) => prepareMarkdown(post.body)
					)
					return { ...post, prepared }
				},
				catch: (error) => {
					if (error instanceof PostNotFoundError) {
						return errors.NOT_FOUND({
							data: {
								why: 'The article is missing or unpublished.',
								fix: 'Check the slug or choose a published article.',
								link: '/blog',
							},
						})
					}
					if (isRateLimit(error)) {
						return errors.TOO_MANY_REQUESTS()
					}
					return errors.INTERNAL_SERVER_ERROR()
				},
			})
		})
	),
}
