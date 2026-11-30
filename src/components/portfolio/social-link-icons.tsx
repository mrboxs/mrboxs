import type { ComponentProps } from 'react'

import {
	IconBrandInstagram,
	IconBrandSpotifyFilled,
	IconBrandTiktokFilled,
	IconBrandYoutubeFilled,
} from '@tabler/icons-react'

// The X and GitHub paths come from chanhdai.com. See LICENSES/chanhdai-icons.txt.
function XIcon(props: ComponentProps<'svg'>) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" {...props}>
			<path d="m22.991 23-8.533-12.612L22.42 1h-2.77l-6.422 7.575L8.105 1H1.123l8.225 12.158L1 23h2.77l6.81-8.03L16.015 23H23zM7.193 2.769l12.49 18.462h-2.76L4.43 2.769z" />
		</svg>
	)
}

function GitHubIcon(props: ComponentProps<'svg'>) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" {...props}>
			<path d="M12 0C5.37 0 0 5.372 0 11.997 0 17.3 3.438 21.795 8.205 23.38c.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.725-4.042-1.609-4.042-1.609C4.422 17.77 3.633 17.4 3.633 17.4c-1.087-.744.084-.73.084-.73 1.205.085 1.838 1.237 1.838 1.237 1.07 1.834 2.809 1.304 3.495.997.108-.775.417-1.304.76-1.604-2.665-.3-5.466-1.332-5.466-5.929 0-1.31.465-2.38 1.235-3.219-.135-.303-.54-1.523.105-3.175 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.4 3-.405 1.02.006 2.04.138 3 .404 2.28-1.551 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.608-2.805 5.623-5.475 5.918.42.36.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.284 0 .315.21.69.825.57C20.565 21.79 24 17.291 24 11.997 24 5.372 18.627 0 12 0" />
		</svg>
	)
}

export const socialLinkIcons = {
	x: XIcon,
	github: GitHubIcon,
	instagram: IconBrandInstagram,
	tiktok: IconBrandTiktokFilled,
	youtube: IconBrandYoutubeFilled,
	spotify: IconBrandSpotifyFilled,
}
