export interface PeerServicesConfig {
  /** Base URL of Identity-Service on the private network, e.g. `http://identity:3001`. */
  identityUrl: string;
  /** Base URL of Tenancy-Service on the private network, e.g. `http://tenancy:3002`. */
  tenancyUrl: string;
  /** Base URL of Payment Service on the private network, e.g. `http://payment:3003`. */
  paymentUrl: string;
  communityUrl: string;
  /** Per-request timeout for internal HTTP calls. */
  timeoutMs: number;
}
