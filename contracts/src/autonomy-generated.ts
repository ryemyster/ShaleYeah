/* Generated from autonomy 0.1.0. Run pnpm generate; do not edit. */

/**
 * What an owner lets an employee save without waiting for a person, and the switch that stops it. These records are data: only the backend that runs the action decides with them.
 */
export type AutonomyRecord = AutonomySettings | AutonomyStop;
export type AutonomyId = string;
export type AutonomyText = string;

export interface AutonomySettings {
	version: "0.1.0";
	kind: "autonomy-settings";
	/**
	 * @maxItems 64
	 */
	policies: AutonomyPolicy[];
}
export interface AutonomyPolicy {
	id: AutonomyId;
	revision: AutonomyId;
	/**
	 * Null means every asset, or every capability that a task needs
	 */
	scope: {
		customerId: AutonomyText;
		employeeId: AutonomyText;
		assetId: AutonomyText | null;
		capability: AutonomyText | null;
	};
	operation: AutonomyText;
	mode: "human_review" | "auto_approve" | "auto_approve_and_notify";
	conditions: {
		qualification: "fixture" | "live";
		maxEvidenceAgeSeconds: number;
		maxPerDay: number;
		/**
		 * @maxItems 32
		 */
		limits: AutonomyLimit[];
		/**
		 * The scorecard policy whose gate must pass, or null to rely on qualification alone
		 */
		scorecard: {
			id: AutonomyText;
			revision: AutonomyText;
		} | null;
	};
	expiresAt: string;
}
/**
 * A number in the proposed action that must be present and within bounds
 */
export interface AutonomyLimit {
	field: string;
	minimum: number | null;
	maximum: number | null;
}
export interface AutonomyStop {
	version: "0.1.0";
	kind: "autonomy-stop";
	stopAll: boolean;
	/**
	 * @maxItems 64
	 */
	stoppedEmployees: AutonomyText[];
}
