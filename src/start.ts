import { createCsrfMiddleware, createStart } from '@tanstack/react-start'

import { evlogRequest } from '#/lib/evlog-middleware'

const csrfMiddleware = createCsrfMiddleware({
	filter: (ctx) => ctx.handlerType === 'serverFn',
})

export const startInstance = createStart(() => ({
	requestMiddleware: [evlogRequest, csrfMiddleware],
}))
