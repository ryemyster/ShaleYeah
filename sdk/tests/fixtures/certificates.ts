import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** A private CA with one server and one client certificate for 127.0.0.1, or null when the
 * openssl command is missing. Files are throwaway and owner-only. */
export async function issueCertificates(directory: string) {
	const file = (name: string) => path.join(directory, name);
	const openssl = (...args: string[]) => run("openssl", args, { cwd: directory });
	try {
		await openssl("version");
	} catch {
		return null;
	}
	const newKey = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
	await openssl(
		"req",
		"-x509",
		...newKey,
		"-days",
		"1",
		"-subj",
		"/CN=Fixture CA",
		"-keyout",
		"ca-key.pem",
		"-out",
		"ca.pem",
	);
	await fs.writeFile(file("san.cnf"), "subjectAltName=IP:127.0.0.1\n");
	for (const name of ["server", "client"]) {
		await openssl("req", ...newKey, "-subj", `/CN=${name}`, "-keyout", `${name}-key.pem`, "-out", `${name}.csr`);
		await openssl(
			"x509",
			"-req",
			"-in",
			`${name}.csr`,
			"-CA",
			"ca.pem",
			"-CAkey",
			"ca-key.pem",
			"-CAcreateserial",
			"-days",
			"1",
			"-extfile",
			"san.cnf",
			"-out",
			`${name}.pem`,
		);
		await fs.chmod(file(`${name}-key.pem`), 0o600);
	}
	return {
		ca: file("ca.pem"),
		server: file("server.pem"),
		serverKey: file("server-key.pem"),
		client: file("client.pem"),
		clientKey: file("client-key.pem"),
	};
}
