export interface Project {
	id: string
	title: string
	link: string
	period: { start: string; end?: string }
	description: string
	skills: ReadonlyArray<string>
}

export const projects = [
	{
		id: 'mrboxs',
		title: 'mrboxs',
		link: 'https://github.com/mrboxs/mrboxs',
		period: { start: '2026-11' },
		description:
			'My personal portfolio and blog, built with React and TanStack Start. It includes a GitHub contribution graph, searchable Markdown posts, a table of contents, and image previews.',
		skills: [
			'TypeScript',
			'React',
			'TanStack Start',
			'TanStack Query',
			'Void',
			'Tailwind CSS',
			'shadcn/ui',
			'Vite+',
			'Cloudflare Workers',
		],
	},
	{
		id: 'boxsmix-ext',
		title: 'Boxsmix',
		link: 'https://github.com/mrboxs/boxsmix-ext',
		period: { start: '2026-12' },
		description:
			'A Spicetify extension for mixing tracks in Spotify Desktop. It uses native beat-matched transitions on supported Premium playback, offers fades on Spotify Free, and helps organize playlists with tempo and key data.',
		skills: ['TypeScript', 'Spicetify', 'Effect', 'Vite+'],
	},
	{
		id: 'boxscast-ext',
		title: 'Boxscast',
		link: 'https://github.com/mrboxs/boxscast-ext',
		period: { start: '2026-12' },
		description:
			'A Spicetify extension that shows the current Spotify Desktop track in a transparent OBS overlay. Streamers can preview themes, adjust colors, and toggle album art and playback progress from a browser dashboard.',
		skills: [
			'TypeScript',
			'Spicetify',
			'React',
			'Void',
			'Tailwind CSS',
			'Vite+',
		],
	},
] as const satisfies ReadonlyArray<Project>
