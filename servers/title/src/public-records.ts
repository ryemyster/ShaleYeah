/** Ownership records of an agency that the operator supplied beside the instruments. They are shown as they
 * were published. They are no instrument, so no share, chain or exception is ever taken from them. */
import { type BoundSource, readTextTable } from "@shaleyeah/sdk";

const MAX_ROWS_SHOWN = 50;

export function describePublicRecords({ source, text }: BoundSource) {
	const { id, revision } = source.artifact;
	const { header, rows } = readTextTable(text);
	return {
		sourceRef: { id, revision },
		asOf: source.evidence.asOf,
		jurisdiction: source.jurisdiction,
		columns: header,
		units: source.units.map(({ field, unit }) => ({ field, unit })),
		rowCount: rows.length,
		rows: rows.slice(0, MAX_ROWS_SHOWN),
		complete: rows.length <= MAX_ROWS_SHOWN,
	};
}
