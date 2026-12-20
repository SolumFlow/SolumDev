import { z } from "zod";

export const httpsUrl = z
	.string()
	.trim()
	.max(2000)
	.url()
	.refine((url) => url.startsWith("https://"), "Only https links");
