/** What a published or operator table of past events holds, so that nobody has to count its rows by hand.
 * It says what was observed. It is never a probability of what will happen. */
import type { PluggableSourceArtifact, SourceArtifact } from "@shaleyeah/contracts";
import { DECIMAL, readTextTable } from "@shaleyeah/sdk";

export function describeObservations(source: SourceArtifact | PluggableSourceArtifact, text: string) {
	const { id, revision } = source.artifact;
	const evidence = { sourceRef: { id, revision }, format: source.format, asOf: source.evidence.asOf };
	if (source.format !== "csv") return evidence;
	const { header, rows } = readTextTable(text);
	const amounts = source.units.map(({ field, unit }) => {
		const reported = rows.map((row) => row[field]).filter((value) => DECIMAL.test(value));
		const values = reported.map(Number);
		return {
			field,
			unit,
			lowest: values.length ? Math.min(...values) : null,
			highest: values.length ? Math.max(...values) : null,
			notReported: rows.length - reported.length,
		};
	});
	return { ...evidence, rowCount: rows.length, columns: header, amounts };
}
