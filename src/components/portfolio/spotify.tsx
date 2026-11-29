import { IconBrandSpotify } from '@tabler/icons-react'

import { profile } from '#/data/profile'

const embedUrl = `https://open.spotify.com/embed/artist/${profile.music.spotifyArtistId}?theme=0`

export function Spotify() {
	return (
		<section
			id="spotify"
			aria-labelledby="spotify-title"
			className="screen-line-top relative isolate scroll-mt-14 border-x border-line"
		>
			<header className="screen-line-bottom flex flex-wrap items-center justify-between gap-x-4 px-4">
				<h2
					id="spotify-title"
					className="font-heading text-3xl font-medium tracking-tight"
				>
					Music
				</h2>
				<a
					href={profile.music.spotifyArtistUrl}
					className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					<IconBrandSpotify className="size-4 shrink-0" aria-hidden="true" />
					{profile.displayName} on Spotify
				</a>
			</header>
			<div className="px-2 py-4 sm:px-4">
				<iframe
					title={`${profile.displayName} top tracks on Spotify`}
					src={embedUrl}
					width="100%"
					height="352"
					loading="lazy"
					allow="encrypted-media"
					className="block w-full rounded-xl border-0 bg-muted"
				/>
			</div>
		</section>
	)
}
