import type { ExternalDevicePollStatus } from './externalOAuthBrokerConstants.ts';
import type { OAuthVaultStatus } from './serviceHelpers.ts';

export type { ExternalDevicePollStatus };

/** Provider-agnostic configuration for an external OAuth2 / RFC-8628 live-streaming identity provider. */
export interface ExternalOAuthProviderConfig {
  readonly providerId: string;
  readonly authorizeEndpoint: string;
  readonly tokenEndpoint: string;
  readonly deviceAuthorizationEndpoint?: string | undefined;
  readonly allowedHosts: ReadonlyArray<string>;
  readonly clientId: string;
  readonly clientSecret?: string | undefined;
  readonly defaultScopes: ReadonlyArray<string>;
}

/** Normalized HTTP response returned by `ExternalOAuthHttpClient`. */
export interface ExternalOAuthHttpResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/** Outbound form-POST transport injected into `ExternalOAuthBrokerService`. */
export interface ExternalOAuthHttpClient {
  postForm(url: string, formBody: Readonly<Record<string, string>>): Promise<ExternalOAuthHttpResponse>;
}

/** Input to initiate an OAuth2 PKCE S256 authorization flow. */
export interface StartPkceAuthInput {
  readonly userId: string;
  readonly providerId: string;
  readonly redirectUri: string;
  readonly scopes?: ReadonlyArray<string> | undefined;
  readonly correlationId: string;
}

/** Client-safe PKCE authorization redirect payload. */
export interface PkceAuthStartResult {
  readonly providerId: string;
  readonly authorizationUrl: string;
  readonly state: string;
  readonly expiresAtEpochSec: number;
}

/** Input to exchange a one-time PKCE authorization code for KMS-vaulted tokens. */
export interface ExchangePkceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly state: string;
  readonly code: string;
  readonly redirectUri: string;
  readonly correlationId: string;
}

/** Input to start an RFC-8628 device authorization flow for Smart TVs. */
export interface StartExternalDeviceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly scopes?: ReadonlyArray<string> | undefined;
  readonly correlationId: string;
}

/** Client-safe RFC-8628 pairing challenge (omits server-held `device_code`). */
export interface ExternalDeviceCodeStartResult {
  readonly providerId: string;
  readonly sessionId: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete?: string | undefined;
  readonly expiresAtEpochSec: number;
  readonly intervalSec: number;
}

/** Input to poll an active RFC-8628 device authorization session. */
export interface PollExternalDeviceCodeInput {
  readonly userId: string;
  readonly providerId: string;
  readonly sessionId: string;
  readonly correlationId: string;
}

/** Result of polling an RFC-8628 device authorization session. */
export interface ExternalDevicePollResult {
  readonly status: ExternalDevicePollStatus;
  readonly intervalSec?: number | undefined;
  readonly vaultStatus?: OAuthVaultStatus | undefined;
}
