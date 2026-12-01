import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import {
	BlogSourceError,
	getPostBySlug,
	listPosts,
	PostNotFoundError,
} from '#/lib/blog.server'
import { handleCrawlerRequest, llmsIndex, sitemap } from '#/lib/crawlers.server'
import type { CrawlerDocument } from '#/lib/crawlers.server'
import { publicUrl } from '#/lib/site'

import { blogMetadata, blogPost } from '../helpers/blog'

vi.mock('void/env', () => ({
	env: {
		APP_URL: 'https://portfolio.example.test',
		VITE_APP_URL: 'https://portfolio.example.test',
	},
}))
vi.mock(import('#/lib/blog.server'), async (original) => ({
	...(await original()),
	listPosts: vi.fn<typeof listPosts>(),
	getPostBySlug: vi.fn<typeof getPostBySlug>(),
}))

function request(document: CrawlerDocument, method = 'GET') {
	return handleCrawlerRequest(
		new Request(`https://untrusted.example/${document}`, { method }),
		document
	)
}

beforeEach(() => {
	vi.resetAllMocks()
	vi.mocked(listPosts).mockResolvedValue([blogMetadata])
	vi.mocked(getPostBySlug).mockResolvedValue(blogPost)
})

describe('crawler endpoints', () => {
	it('serves robots independently of GitHub, using the trusted canonical host', async () => {
		vi.mocked(listPosts).mockRejectedValue(new Error('offline'))
		const response = await request('robots')
		expect(response.status).toBe(200)
		const text = await response.text()
		expect(text).toContain(`Sitemap: ${publicUrl('/sitemap.xml')}`)
		expect(text).toContain('User-agent: *\nAllow: /')
		expect(text).not.toContain('Disallow: /api/\n')
		expect(text).not.toContain('untrusted.example')
		expect(listPosts).not.toHaveBeenCalled()
	})

	it('serves current canonical pages and cover images, with no fabricated modification dates', async () => {
		const response = await request('sitemap')
		expect(response.headers.get('Content-Type')).toBe(
			'application/xml; charset=utf-8'
		)
		expect(response.headers.get('Cache-Control')).toBe('no-store')
		const body = await response.text()
		expect(body).toContain(`<loc>${publicUrl('/blog/tulisan-pertama')}</loc>`)
		expect(body).toContain(
			`<image:loc>${publicUrl('/api/blog/assets/tulisan-pertama/cover.png')}</image:loc>`
		)
		expect(body).not.toContain('<lastmod>')
		expect(body).not.toContain('untrusted.example')
		vi.mocked(listPosts).mockResolvedValue([])
		expect(await (await request('sitemap')).text()).not.toContain(
			'/blog/tulisan-pertama'
		)
	})

	it('omits malformed cover paths and encodes page paths safely in XML', () => {
		const text = sitemap([
			{
				...blogMetadata,
				slug: 'a&<b',
				cover: {
					...blogMetadata.cover,
					src: { ...blogMetadata.cover.src, path: '../private' },
				},
			},
		])
		expect(text).toContain('/blog/a%26%3Cb')
		expect(text).not.toContain('image:image>')
		expect(text).not.toContain('../private')
	})

	it('provides attributed text and Markdown links for public articles', async () => {
		const response = await request('llms')
		expect(response.headers.get('Content-Type')).toBe(
			'text/plain; charset=utf-8'
		)
		const body = await response.text()
		expect(body).toContain(`# MrBoxs`)
		expect(body).toContain(publicUrl('/blog/tulisan-pertama.md'))
		expect(body).toContain('Written by MrBoxs')
		expect(body).toContain('https://github.com/mrboxs/mrboxs')
		expect(body).not.toContain('www.linkedin.com')
		expect(llmsIndex([])).toContain('No published posts yet.')
		expect(llmsIndex([{ ...blogMetadata, title: 'A [label]\\' }])).toContain(
			'A \\[label\\]\\\\'
		)
	})

	it('serves the full text through the published-post reader', async () => {
		const response = await request('llms-full')
		const body = await response.text()
		expect(body).toContain(blogPost.body)
		expect(body).toContain(`Source: ${publicUrl('/blog/tulisan-pertama')}`)
		expect(getPostBySlug).toHaveBeenCalledExactlyOnceWith(
			blogPost.slug,
			expect.any(AbortSignal)
		)
	})

	it('reads at most four full articles at a time and preserves list order', async () => {
		const slugs = ['newest', 'second', 'third', 'fourth', 'fifth', 'oldest']
		vi.mocked(listPosts).mockResolvedValue(
			slugs.map((slug) => ({ ...blogMetadata, slug }))
		)
		let releaseFirst!: () => void
		let releaseOthers!: () => void
		const first = new Promise<void>((resolve) => {
			releaseFirst = resolve
		})
		const others = new Promise<void>((resolve) => {
			releaseOthers = resolve
		})
		vi.mocked(getPostBySlug).mockImplementation(async (slug) => {
			await (slug === slugs[0] ? first : others)
			return { ...blogPost, slug }
		})

		const pending = request('llms-full')
		try {
			await vi.waitFor(() => expect(getPostBySlug).toHaveBeenCalledTimes(4))
			releaseOthers()
			await vi.waitFor(() =>
				expect(getPostBySlug).toHaveBeenCalledTimes(slugs.length)
			)
		} finally {
			releaseFirst()
			releaseOthers()
		}
		const response = await pending
		expect(response.status).toBe(200)
		expect((await response.text()).match(/^Source: .+$/gm)).toEqual(
			slugs.map((slug) => `Source: ${publicUrl(`/blog/${slug}`)}`)
		)
	})

	it('serves an RSS feed with canonical URLs and escaped summaries without reading article bodies', async () => {
		vi.mocked(listPosts).mockResolvedValue([
			{ ...blogMetadata, title: 'A & B', description: 'Use <code> & text.' },
		])
		const response = await request('rss')
		expect(response.status).toBe(200)
		expect(response.headers.get('Content-Type')).toBe(
			'application/rss+xml; charset=utf-8'
		)
		const body = await response.text()
		expect(body).toContain('<rss version="2.0"')
		expect(body).toContain(`href="${publicUrl('/rss.xml')}" rel="self"`)
		expect(body).toContain('<title>A &amp; B</title>')
		expect(body).toContain(
			'<description>Use &amp;lt;code&amp;gt; &amp;amp; text.</description>'
		)
		expect(body).toContain(
			`<guid isPermaLink="true">${publicUrl('/blog/tulisan-pertama')}</guid>`
		)
		expect(body).toContain(
			`<pubDate>${new Date(blogMetadata.publishedAt).toUTCString()}</pubDate>`
		)
		expect(body).not.toContain('untrusted.example')
		expect(getPostBySlug).not.toHaveBeenCalled()
	})

	it.each(['robots', 'sitemap', 'rss', 'llms', 'llms-full'] as const)(
		'supports HEAD and rejects writes for %s',
		async (document) => {
			const head = await request(document, 'HEAD')
			expect(head.status).toBe(200)
			expect(await head.text()).toBe('')
			vi.clearAllMocks()
			const write = await request(document, 'POST')
			expect(write.status).toBe(405)
			expect(write.headers.get('Allow')).toBe('GET, HEAD')
			expect(listPosts).not.toHaveBeenCalled()
		}
	)

	it('returns an explicit failure when GitHub is unavailable instead of an empty sitemap', async () => {
		vi.mocked(listPosts).mockRejectedValue(
			new Error('private repository and secret token')
		)
		const response = await request('sitemap')
		expect(response.status).toBe(503)
		expect(response.headers.get('X-Robots-Tag')).toBe('noindex')
		expect(response.headers.get('Retry-After')).toBe('60')
		expect(await response.text()).toBe(
			'Site information temporarily unavailable'
		)
	})

	it('handles missing configuration and publication changes without exposing content', async () => {
		vi.mocked(listPosts).mockRejectedValueOnce(
			new BlogSourceError('configuration')
		)
		expect((await request('llms')).status).toBe(500)
		vi.mocked(getPostBySlug)
			.mockRejectedValueOnce(new BlogSourceError('configuration'))
			.mockRejectedValueOnce(new PostNotFoundError())
		expect((await request('llms-full')).status).toBe(500)
		const response = await request('llms-full')
		expect(response.status).toBe(503)
		expect(await response.text()).not.toContain(blogPost.title)
	})
})
