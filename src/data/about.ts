import { profile } from '#/data/profile'

export const about = {
	title: 'so, who am i?',
	paragraphs: [
		`i'm ${profile.displayName}, a web developer from ${profile.location}. i built two Spicetify extensions for Spotify Desktop. Boxsmix lets you mix tracks, and Boxscast shows what's playing in OBS.`,
		`before getting into software development, i spent a lot of time exploring video editing, motion graphics, graphic design, and music production. i released the “${profile.music.releaseTitle}” remix on Spotify as ${profile.displayName}.`,
		"eventually, i found my way back to web development, something i had explored long before all of that. since then, i've been diving deeper into programming, learning fundamentals, and exploring the javascript ecosystem with a little help from coding agents along the way.",
		"i'm having a lot of fun with this dev arc, constantly trying new things, breaking stuff, and figuring things out.",
	],
	closing: "so, what am i? honestly, i'm still figuring that out.",
} as const
