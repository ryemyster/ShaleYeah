/** Well logs in WITSML 1.4.1.1, the XML that rigs and service companies exchange (Energistics). */
import type { DatasetLayer, DatasetValue } from "../plugins.js";
import { type Cell, datasetFormat, invalid, LayerBuilder, scalar } from "./dataset.js";
import { type XmlEvent, xmlEventsOf } from "./xml.js";

const FACTS: Record<string, string> = {
	nameWell: "well",
	nameWellbore: "wellbore",
	serviceCompany: "company",
	indexType: "indexType",
	direction: "direction",
	creationDate: "created",
};
const list = (text: string) => text.split(",").map((item) => item.trim());

/** One log while it is being read. Its columns are named just before its rows. */
class Log {
	name = "";
	private readonly facts: Record<string, DatasetValue> = {};
	private missing = "";
	private columns: string[] = [];
	private readonly units = new Map<string, string>();
	private layer: LayerBuilder | undefined;

	/** `inside` is the element that holds this one. */
	close({ name, text }: XmlEvent, inside: string): void {
		if (inside === "log" && name === "name") this.name = text.trim();
		else if (inside === "log" && name === "nullValue") this.missing = text.trim();
		else if (inside === "log" && name in FACTS) this.facts[FACTS[name]] = text.trim();
		else if (name === "mnemonicList") this.columns = list(text);
		else if (name === "unitList") this.addUnits(list(text));
		else if (name === "data" && inside === "logData") this.addRow(text);
	}
	private addUnits(units: string[]): void {
		if (units.length !== this.columns.length) invalid("a log has another number of units than columns");
		units.forEach((unit, index) => {
			if (unit && unit !== "unitless") this.units.set(this.columns[index], unit);
		});
	}
	private addRow(text: string): void {
		this.layer ??= new LayerBuilder(this.name, this.columns);
		const values = list(text);
		if (!this.columns[0] || values.length !== this.columns.length)
			invalid("a row has another number of values than columns");
		const cell = (value: string): Cell => (value === "" || value === this.missing ? null : scalar(value));
		this.layer.add(values.map((value, index) => [this.columns[index], cell(value)] as const));
	}
	finish(units: Parameters<LayerBuilder["finish"]>[0]): DatasetLayer {
		this.layer ??= new LayerBuilder(this.name, this.columns);
		return this.layer.finish(units, undefined, { units: this.units, facts: this.facts });
	}
}

export const witsmlFormat = datasetFormat("witsml", { id: "witsml-log", version: "0.1.0" }, (bytes, units) => {
	const layers: DatasetLayer[] = [];
	const path: string[] = [];
	let log: Log | undefined;
	for (const event of xmlEventsOf(bytes, ["logs"], "this is not a WITSML log")) {
		if (event.type === "open") {
			if (!path.length && !event.attributes.version?.startsWith("1.4.")) invalid("this is another version of WITSML");
			path.push(event.name);
			if (event.name === "log") log = new Log();
			continue;
		}
		path.pop();
		if (event.name === "log" && log) layers.push(log.finish(units));
		else log?.close(event, path.at(-1) ?? "");
	}
	return { kind: "log", title: null, layers };
});
