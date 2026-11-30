import { createServerFn } from '@tanstack/react-start'
import {
	setResponseHeader,
	setResponseStatus,
} from '@tanstack/react-start/server'

import { Data, Effect } from 'effect'

import { profile } from '#/data/profile'

import { parseGitHubContributions } from './github-contributions'

class GitHubContributionsError extends Data.TaggedError(
	'GitHubContributionsError'
)<{ readonly kind: 'request' | 'invalid-response' }> {}

const loadGitHubContributions = Effect.gen(function* () {
	const result = yield* Effect.tryPromise({
		try: async (signal) => {
			const response = await fetch(
				`https://github-contributions-api.jogruber.de/v4/${profile.githubUsername}?y=last`,
				{ signal, headers: { Accept: 'application/json' } }
			)
			if (!response.ok) {
				await response.body?.cancel()
				return null
			}
			const payload: unknown = await response.json()
			return { payload }
		},
		catch: () => new GitHubContributionsError({ kind: 'request' }),
	})
	if (!result) {
		return yield* new GitHubContributionsError({ kind: 'request' })
	}

	return yield* Effect.try({
		try: () => parseGitHubContributions(result.payload),
		catch: () => new GitHubContributionsError({ kind: 'invalid-response' }),
	})
}).pipe(Effect.timeout('8 seconds'))

export const getGitHubContributions = createServerFn({ method: 'GET' }).handler(
	async () => {
		try {
			const data = await Effect.runPromise(loadGitHubContributions)
			setResponseHeader(
				'Cache-Control',
				'public, max-age=3600, stale-while-revalidate=86400'
			)
			return data
		} catch {
			setResponseStatus(502)
			setResponseHeader('Cache-Control', 'no-store')
			throw new Error('GitHub activity is temporarily unavailable.')
		}
	}
)
