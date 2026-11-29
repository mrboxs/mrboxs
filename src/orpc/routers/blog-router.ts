import { handlerGen } from '@orpc/effect'
import { Effect } from 'effect'
import { createError } from 'evlog'

import { ORPC_ERRORS } from '#/constants/orpc-errors'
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
				try: () => getBlogRevision(),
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
				try: () => listPosts(),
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
				try: async () => {
					const post = await getPostBySlug(input.params.slug)
					const { prepareMarkdown } =
						await import('#/lib/markdown-prepare.server')
					return { ...post, prepared: await prepareMarkdown(post.body) }
				},
				catch: (error) => {
					if (error instanceof PostNotFoundError) {
						return createError({
							code: 'NOT_FOUND',
							...ORPC_ERRORS.NOT_FOUND,
							why: 'The article is missing or unpublished.',
							fix: 'Check the slug or choose a published article.',
							link: '/blog',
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
