import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, realpathSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { exactRefSchema, reviewJson } from "@shaleyeah/sdk";
import type { z } from "zod";
import { QAError } from "./qa-error.js";
import type { QAInput } from "./qa-rules.js";

type QARef = z.infer<typeof exactRefSchema>;
type QAScope = QAInput["scope"];

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
/** Results of another customer, asset, task or employee do not exist for this one. */
const namespaceOf = ({ customerId, assetId, taskId, employeeId }: QAScope) =>
	hash(reviewJson({ customerId, assetId, taskId, employeeId }));
interface Stored {
	id: string;
	namespace: string;
	digest: string;
	body: string;
	expires: string;
}
/** Executing service-owned private immutable artifacts; task/source rights are rechecked by QAService. */
export class QAResultStore {
	private readonly root: string;
	private readonly file: string;
	private readonly identity: { rootDev: number; rootIno: number; fileDev: number; fileIno: number };
	private readonly db: DatabaseSync;
	private closed = false;
	constructor(
		directory: string,
		private readonly options: { maxRecords?: number; maxBytes?: number; clock?: () => Date } = {},
	) {
		if (
			!Number.isSafeInteger(options.maxRecords ?? 1000) ||
			(options.maxRecords ?? 1000) < 1 ||
			(options.maxRecords ?? 1000) > 100000 ||
			!Number.isSafeInteger(options.maxBytes ?? 8_000_000) ||
			(options.maxBytes ?? 8_000_000) < 1024 ||
			(options.maxBytes ?? 8_000_000) > 8_000_000
		)
			throw new QAError("configuration");
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		const root = lstatSync(directory);
		if (
			!root.isDirectory() ||
			root.isSymbolicLink() ||
			root.mode & 0o077 ||
			(process.getuid && root.uid !== process.getuid())
		)
			throw new QAError("storage_policy");
		this.root = realpathSync(directory);
		this.file = path.join(this.root, "results.sqlite");
		const fd = openSync(
			this.file,
			constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK,
			0o600,
		);
		try {
			const info = fstatSync(fd);
			if (!info.isFile() || info.nlink !== 1 || info.mode & 0o077 || (process.getuid && info.uid !== process.getuid()))
				throw new QAError("storage_policy");
			this.identity = { rootDev: root.dev, rootIno: root.ino, fileDev: info.dev, fileIno: info.ino };
		} finally {
			closeSync(fd);
		}
		this.db = new DatabaseSync(this.file);
		this.db.exec(
			"PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY, namespace TEXT NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL, expires TEXT NOT NULL)",
		);
	}
	private check() {
		if (this.closed) throw new QAError("storage_unavailable");
		for (const [file, dev, ino, directory] of [
			[this.root, this.identity.rootDev, this.identity.rootIno, true],
			[this.file, this.identity.fileDev, this.identity.fileIno, false],
		] as const) {
			const info = lstatSync(file);
			if (
				info.isSymbolicLink() ||
				(directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) ||
				info.dev !== dev ||
				info.ino !== ino ||
				info.mode & 0o077 ||
				(process.getuid && info.uid !== process.getuid())
			)
				throw new QAError("storage_policy");
		}
	}
	private now() {
		return (this.options.clock?.() ?? new Date()).getTime();
	}
	put(scope: QAScope, payload: unknown, expiresAt: string): QARef {
		this.check();
		const namespace = namespaceOf(scope),
			body = reviewJson(payload);
		if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= this.now())
			throw new QAError("invalid_expiry");
		if (Buffer.byteLength(body) > (this.options.maxBytes ?? 8_000_000)) throw new QAError("artifact_limit");
		const digest = hash(body),
			id = `result.qa.${hash(reviewJson({ namespace, digest }))}`;
		const ref = { id, revision: "r1" };
		this.db.exec("BEGIN IMMEDIATE");
		try {
			this.db
				.prepare("DELETE FROM results WHERE id<>? AND julianday(expires)<=julianday(?)")
				.run(id, new Date(this.now()).toISOString());
			const existing = this.db.prepare("SELECT * FROM results WHERE id=?").get(id) as unknown as Stored | undefined;
			if (existing) {
				if (existing.namespace !== namespace || existing.digest !== digest || existing.body !== body)
					throw new QAError("artifact_conflict");
				if (Date.parse(existing.expires) <= this.now()) throw new QAError("expired");
			} else {
				const count = this.db.prepare("SELECT COUNT(*) AS total FROM results").get()!;
				if (Number(count.total) >= (this.options.maxRecords ?? 1000)) throw new QAError("store_limit");
				this.db
					.prepare("INSERT INTO results(id,namespace,digest,body,expires) VALUES(?,?,?,?,?)")
					.run(id, namespace, digest, body, expiresAt);
			}
			this.db.exec("COMMIT");
			return ref;
		} catch (error) {
			this.db.exec("ROLLBACK");
			throw error;
		}
	}
	get(scope: QAScope, reference: QARef): unknown {
		this.check();
		const ref = exactRefSchema.parse(reference),
			namespace = namespaceOf(scope);
		const stored = this.db.prepare("SELECT * FROM results WHERE id=?").get(ref.id) as unknown as Stored | undefined;
		// The same answer for a result of somebody else and for one that never was, so that it gives nothing away.
		if (!stored || stored.namespace !== namespace)
			throw new QAError("unknown_result", "without an ID it is the newest result");
		if (Date.parse(stored.expires) <= this.now()) {
			this.db.prepare("DELETE FROM results WHERE id=? AND namespace=?").run(ref.id, namespace);
			throw new QAError("expired");
		}
		if (hash(stored.body) !== stored.digest || ref.revision !== "r1") throw new QAError("artifact_conflict");
		return JSON.parse(stored.body);
	}
	/** The result that was kept last and can still be read. */
	newest(scope: QAScope): QARef | undefined {
		this.check();
		const found = this.db
			.prepare(
				"SELECT id FROM results WHERE namespace=? AND julianday(expires)>julianday(?) ORDER BY rowid DESC LIMIT 1",
			)
			.get(namespaceOf(scope), new Date(this.now()).toISOString());
		return found && { id: String(found.id), revision: "r1" };
	}
	close() {
		if (!this.closed) {
			this.db.close();
			this.closed = true;
		}
	}
}
