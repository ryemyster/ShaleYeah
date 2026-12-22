/** AWS Signature Version 4 for reading one object. It is short and checked against the
 * examples that AWS publishes, so the package needs no cloud SDK. */
import { createHash, createHmac } from "node:crypto";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();

/** Percent-encode everything except the characters that the signing rules leave alone. */
export const strictEncode = (text: string) =>
	encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

export function signGet(request: {
	/** Its path must already be encoded with `strictEncode`. */
	url: URL;
	headers: Record<string, string>;
	region: string;
	accessKeyId: string;
	secret: string;
	now: Date;
}): Record<string, string> & { authorization: string } {
	const { url, region, accessKeyId, secret } = request;
	const time = request.now.toISOString().replace(/[-:]|\.\d{3}/g, "");
	const date = time.slice(0, 8);
	const emptyBody = sha256("");
	const headers: Record<string, string> = {
		...request.headers,
		host: url.host,
		"x-amz-content-sha256": emptyBody,
		"x-amz-date": time,
	};
	const names = Object.keys(headers).sort();
	const query = [...url.searchParams]
		.map(([name, value]) => `${strictEncode(name)}=${strictEncode(value)}`)
		.sort()
		.join("&");
	const canonical = [
		"GET",
		url.pathname,
		query,
		...names.map((name) => `${name}:${headers[name]}`),
		"",
		names.join(";"),
		emptyBody,
	].join("\n");
	const scope = `${date}/${region}/s3/aws4_request`;
	const key = [date, region, "s3", "aws4_request"].reduce<string | Buffer>(hmac, `AWS4${secret}`);
	const signature = hmac(key, ["AWS4-HMAC-SHA256", time, scope, sha256(canonical)].join("\n")).toString("hex");
	return {
		...headers,
		authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope},SignedHeaders=${names.join(";")},Signature=${signature}`,
	};
}
