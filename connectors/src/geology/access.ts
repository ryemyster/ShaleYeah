/**
 * Microsoft Access databases, `.mdb` and `.accdb`. Several state agencies publish their well records
 * this way. It is a separate import, because only a host that needs it installs the reader.
 */
import MDBReader, { type Value } from "mdb-reader";
import type { DatasetLayer } from "../plugins.js";
import { type Cell, datasetFormat, invalid, LayerBuilder, MAX_ROWS } from "./dataset.js";

/** Exact decimals arrive as text and big numbers as `bigint`; both keep their text if they must. */
function cell(value: Value, type: string): Cell {
	if (typeof value === "bigint" || type === "currency" || type === "numeric") {
		const number = Number(value);
		return value === null ? null : Number.isSafeInteger(Math.trunc(number)) ? number : String(value);
	}
	// A list of attached files. Their names are shown, and their contents are not opened.
	if (Array.isArray(value)) return value.map(({ name }) => name).join(", ");
	return value as Cell;
}

export const accessFormat = datasetFormat("access", { id: "mdb-reader", version: "3.2.0" }, (bytes, units) => {
	const database = new MDBReader(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
	// Older versions only record a password and do not encrypt, so the file would open without it.
	if (database.getPassword()) invalid("the database has a password");
	const layers: DatasetLayer[] = [];
	const notRead: string[] = [];
	for (const name of database.getTableNames()) {
		const table = database.getTable(name);
		if (table.rowCount > MAX_ROWS) invalid("too many rows");
		const columns = table.getColumns();
		const layer = new LayerBuilder(
			name,
			columns.map((column) => column.name),
		);
		for (const row of table.getData())
			layer.add(columns.map((column) => [column.name, cell(row[column.name], column.type)]));
		layers.push(layer.finish(units));
	}
	// A linked table lives in another file. Its name is known here, and it is never opened.
	for (const name of database.getTableNames({ normalTables: false, linkedTables: true }))
		notRead.push(`${name} (linked table)`);
	return { kind: "table", title: null, layers, notRead };
});
