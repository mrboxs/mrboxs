import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test'

import { getGitHubContributions } from '#/lib/github-contributions.functions'

const { setResponseHeader, setResponseStatus } = vi.hoisted(() => ({
	setResponseHeader: vi.fn<(name: string, value: string) => void>(),
	setResponseStatus: vi.fn<(status: number) => void>(),
}))

vi.mock('@tanstack/react-start', () => ({
	createServerFn: () => ({
		handler: (fn: unknown, implementation = fn) => implementation,
	}),
}))
vi.mock('@tanstack/react-start/server', () => ({
	setResponseHeader,
	setResponseStatus,
}))

const fetch = vi.fn<typeof globalThis.fetch>()

beforeEach(() => {
	vi.resetAllMocks()
	vi.stubGlobal('fetch', fetch)
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

it('returns validated contributions with the public cache policy', async () => {
	fetch.mockResolvedValue(
		Response.json({
			contributions: [{ date: '2026-11-29', count: 2, level: 1 }],
		})
	)

	expect(await getGitHubContributions()).toEqual({
		contributions: [{ date: '2026-11-29', count: 2, level: 1 }],
		total: 2,
		from: '2026-11-29',
		to: '2026-11-29',
	})
	expect(setResponseHeader).toHaveBeenCalledWith(
		'Cache-Control',
		'public, max-age=3600, stale-while-revalidate=86400'
	)
	expect(setResponseStatus).not.toHaveBeenCalled()
})

it.each([
	[
		'an upstream HTTP error',
		() => new Response('Untrusted details', { status: 503 }),
	],
	['invalid JSON', () => new Response('Untrusted details')],
	['invalid contribution data', () => Response.json({ contributions: null })],
])('returns a sanitized 502 for %s', async (_label, response) => {
	fetch.mockResolvedValue(response())

	await expect(getGitHubContributions()).rejects.toThrow(
		'GitHub activity is temporarily unavailable.'
	)
	expect(setResponseStatus).toHaveBeenCalledWith(502)
	expect(setResponseHeader).toHaveBeenCalledExactlyOnceWith(
		'Cache-Control',
		'no-store'
	)
})

it('cancels an unread HTTP error response body', async () => {
	const cancel = vi.fn<() => void>()
	fetch.mockResolvedValue(
		new Response(new ReadableStream<Uint8Array>({ cancel }), { status: 503 })
	)

	await expect(getGitHubContributions()).rejects.toThrow(
		'GitHub activity is temporarily unavailable.'
	)
	expect(cancel).toHaveBeenCalledTimes(1)
	expect(setResponseStatus).toHaveBeenCalledWith(502)
})

it('aborts a stalled response body at the eight-second deadline', async () => {
	vi.useFakeTimers()
	let signal: AbortSignal | null | undefined
	fetch.mockImplementation((_input, options) => {
		signal = options?.signal
		return Promise.resolve(
			new Response(
				new ReadableStream<Uint8Array>({
					start(controller) {
						signal?.addEventListener(
							'abort',
							() =>
								controller.error(
									new DOMException('Request aborted', 'AbortError')
								),
							{ once: true }
						)
					},
				})
			)
		)
	})

	const pending = getGitHubContributions().catch((error: unknown) => error)
	await vi.advanceTimersByTimeAsync(7_999)
	expect(signal?.aborted).toBe(false)

	await vi.advanceTimersByTimeAsync(1)
	expect(await pending).toMatchObject({
		message: 'GitHub activity is temporarily unavailable.',
	})
	expect(signal?.aborted).toBe(true)
	expect(setResponseStatus).toHaveBeenCalledWith(502)
	expect(setResponseHeader).toHaveBeenCalledExactlyOnceWith(
		'Cache-Control',
		'no-store'
	)
})
