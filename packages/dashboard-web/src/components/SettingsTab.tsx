import React from "react";
import { AdvancedSettingsCard } from "./overview/AdvancedSettingsCard";
import { CacheKeepaliveCard } from "./overview/CacheKeepaliveCard";
import { ClaudeCodeEndpointsCard } from "./overview/ClaudeCodeEndpointsCard";
import { CostTrackingCard } from "./overview/CostTrackingCard";
import { CredentialMaskingCard } from "./overview/CredentialMaskingCard";
import { DataRetentionCard } from "./overview/DataRetentionCard";
import { GithubTokenCard } from "./overview/GithubTokenCard";
import { OpenAIGatewaysCard } from "./overview/OpenAIGatewaysCard";
import { OpenObserveCard } from "./overview/OpenObserveCard";
import { PostgresConfigCard } from "./overview/PostgresConfigCard";
import { RequestStorageCard } from "./overview/RequestStorageCard";
import { RetryCard } from "./overview/RetryCard";
import { RoutingCard } from "./overview/RoutingCard";
import { SystemCacheTtlCard } from "./overview/SystemCacheTtlCard";
import { UsageThrottlingCard } from "./overview/UsageThrottlingCard";

export const SettingsTab = React.memo(() => {
	return (
		<div className="space-y-6">
			{/* Configuration Cards Grid */}
			<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<RoutingCard />
				<CacheKeepaliveCard />
				<SystemCacheTtlCard />
				<UsageThrottlingCard />
				<CostTrackingCard />
				<CredentialMaskingCard />
				<DataRetentionCard />
				<RequestStorageCard />
				<RetryCard />
				<PostgresConfigCard />
				<GithubTokenCard />
				<OpenObserveCard />
				<ClaudeCodeEndpointsCard />
				<OpenAIGatewaysCard />
				<AdvancedSettingsCard />
			</div>
		</div>
	);
});
