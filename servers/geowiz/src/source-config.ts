import { constants } from "node:fs";
import fs from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import {
	createConnectorRuntime,
	httpsTransport,
	oauth2ClientCredentials,
	operatorFileTransport,
	SourceAccessError,
	type SourceAuditEvent,
	s3Transport,
	standardFormats,
	staticKeyAuth,
} from "@shaleyeah/connectors";
import { accessFormat } from "@shaleyeah/connectors/access";
import { geologyFormats } from "@shaleyeah/connectors/geology";
import { sftpTransport } from "@shaleyeah/connectors/sftp";
import { validateConnectorConfiguration } from "@shaleyeah/contracts";
import { type CredentialResolver, connectorCredentialResolver, readPrivateJson } from "@shaleyeah/sdk";

/** Every reviewed format. A source in any other format is refused when Geowiz starts. */
export const installedFormats = [...standardFormats, ...geologyFormats, accessFormat];

/** Local private-file bootstrap. Other runtimes inject their own policy/secret services. */
export async function readPrivateSourceConfig(file: string): Promise<unknown> {
	try {
		return await readPrivateJson(file);
	} catch {
		throw new SourceAccessError("access_denied");
	}
}

export async function loadSourceBinding(
	file: string,
	audit: (event: SourceAuditEvent) => Promise<void>,
	credentials?: CredentialResolver,
) {
	const config = validateConnectorConfiguration(await readPrivateSourceConfig(file));
	const runtime = createConnectorRuntime(config, {
		transports: [operatorFileTransport, httpsTransport, s3Transport, sftpTransport],
		authProviders: [staticKeyAuth, oauth2ClientCredentials],
		formats: installedFormats,
		audit,
		resolveCredential: credentials && connectorCredentialResolver(credentials),
		currentGrant: async () => {
			const current = validateConnectorConfiguration(await readPrivateSourceConfig(file));
			if (!isDeepStrictEqual({ ...current, grant: null }, { ...config, grant: null }))
				throw new SourceAccessError("revision_mismatch");
			return current.grant;
		},
	});
	return {
		runtime,
		principal: {
			subjectId: config.grant.subjectId,
			customerId: config.scope.customerId,
			employeeId: config.scope.employeeId,
			scopes: [...new Set([...config.manifest.requiredScopes, ...config.grant.requiredScopes])],
		},
	};
}

export function createFileSourceAudit(file: string) {
	return async (event: SourceAuditEvent) => {
		const handle = await fs.open(
			file,
			constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK,
			0o600,
		);
		try {
			const stat = await handle.stat();
			if (!stat.isFile() || stat.nlink !== 1 || stat.mode & 0o077 || (process.getuid && stat.uid !== process.getuid()))
				throw new SourceAccessError("access_denied");
			await handle.writeFile(`${JSON.stringify(event)}\n`);
			await handle.sync();
		} finally {
			await handle.close();
		}
	};
}
