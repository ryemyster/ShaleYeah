import {
	type ConnectorRuntime,
	createConnectorRuntime,
	httpsTransport,
	oauth2ClientCredentials,
	operatorFileTransport,
	s3Transport,
	standardFormats,
	staticKeyAuth,
} from "@shaleyeah/connectors";
import { accessFormat } from "@shaleyeah/connectors/access";
import { geologyFormats } from "@shaleyeah/connectors/geology";
import { sftpTransport } from "@shaleyeah/connectors/sftp";
import {
	type CredentialResolver,
	connectorCredentialResolver,
	type LocalRole,
	localBindingFields,
	openLocalBinding,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { GeologyError, GeologyService } from "./geology-service.js";
import { parseReviewPolicy, ReviewWorkflow } from "./review-workflow.js";

/** Every reviewed format. A source in any other format is refused when Geowiz starts. */
export const installedFormats = [...standardFormats, ...geologyFormats, accessFormat];

// A log may be a century old, a price list may not. The connector configuration states the age for its sources.
const { maxSourceAgeSeconds: _connectorStatesIt, ...bindingFields } = localBindingFields;
const schema = z.object({ ...bindingFields, version: z.literal("0.1.0") }).strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "geowiz", version: "1.0.0" },
	settings: schema,
	mayChange: [],
	readScope: "source:read",
	humanScope: "geowiz:human-review",
	parsePolicy: parseReviewPolicy,
	refuse: (code) => new GeologyError(code),
};

/** Open the operator's private file: the task, its sources and who reviews. `credentials` sign in to a data room. */
export async function loadGeologyBinding(
	file: string,
	{ credentials, clock }: { credentials?: CredentialResolver; clock?: () => Date } = {},
) {
	const local = await openLocalBinding(file, role, clock);
	const connected: { sources?: ConnectorRuntime } = {};
	const fetchSource = local.fetchFrom((connector, access) => {
		connected.sources = createConnectorRuntime(connector, {
			...access,
			transports: [operatorFileTransport, httpsTransport, s3Transport, sftpTransport],
			authProviders: [staticKeyAuth, oauth2ClientCredentials],
			formats: installedFormats,
			resolveCredential: credentials && connectorCredentialResolver(credentials),
		});
		return connected.sources;
	});
	if (!connected.sources) throw new GeologyError("configuration");
	const service = new GeologyService({
		current: local.currentSources([]),
		sources: connected.sources,
		fetchSource,
		contentGuard: local.contentGuard,
	});
	// With event data, a server refuses every client that sends none. Geowiz also serves clients that know nothing
	// about it, such as Claude Desktop, so the launcher decides. Reads and reviews are recorded either way.
	const { events: _forCorrelatedClients, ...binding } = local.serve(
		service,
		(directory, review) => new ReviewWorkflow(directory, { ...review, service }),
	);
	return binding;
}
