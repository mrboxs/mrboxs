import type { ComponentProps, ReactNode } from 'react'

import { cn } from 'cn'

import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'

export function BlogPostGrid({ className, ...props }: ComponentProps<'ul'>) {
	return (
		<div className="relative -mx-px pt-4">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 -z-1 grid grid-cols-2 gap-4 max-sm:hidden"
			>
				<div className="border-r border-line" />
				<div className="border-l border-line" />
			</div>
			<ul
				className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', className)}
				{...props}
			/>
		</div>
	)
}

export function BlogPostGridItem({ children }: { children: ReactNode }) {
	return (
		<li className="max-sm:screen-line-bottom max-sm:screen-line-top sm:nth-[2n+1]:screen-line-bottom sm:nth-[2n+1]:screen-line-top">
			{children}
		</li>
	)
}

export function BlogPostGridSkeleton({ className }: { className?: string }) {
	return (
		<BlogPostGrid aria-hidden="true" className={className}>
			{[1, 2, 3, 4].map((slot) => (
				<BlogPostGridItem key={slot}>
					<Card
						variant="ghost"
						className="pointer-events-none h-full gap-2 p-2"
					>
						<CardContent className="px-0">
							<Skeleton className="aspect-1200/630 w-full rounded-xl" />
						</CardContent>
						<CardHeader className="gap-1 p-2">
							<CardTitle>
								<Skeleton className="h-6 w-5/6" />
							</CardTitle>
							<CardDescription>
								<Skeleton className="h-5 w-24" />
							</CardDescription>
						</CardHeader>
					</Card>
				</BlogPostGridItem>
			))}
		</BlogPostGrid>
	)
}
