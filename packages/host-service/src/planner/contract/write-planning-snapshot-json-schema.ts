import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { planningSnapshotJsonSchema } from "./planning-snapshot-schema";

export const JSON_SCHEMA_FILE = join(
	import.meta.dirname,
	"planning-snapshot.v1.schema.json",
);

export function renderPlanningSnapshotJsonSchema(): string {
	return `${JSON.stringify(planningSnapshotJsonSchema(), null, "\t")}\n`;
}

if (import.meta.main) {
	writeFileSync(JSON_SCHEMA_FILE, renderPlanningSnapshotJsonSchema());
}
