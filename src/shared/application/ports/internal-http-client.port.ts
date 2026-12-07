import { PeerService } from '../http/peer-service.enum';

export interface InternalHttpGetOptions {
  query?: Record<string, string | number | boolean | undefined>;
  /**
   * Forward the caller's access token instead of sending `X-Service-Token`.
   * Use it when the call is made on behalf of a user.
   */
  bearerToken?: string;
}

export type InternalHttpPostResult<T> =
  | { kind: 'response'; httpStatus: number; body: T }
  | { kind: 'unavailable' | 'uncertain' };

export interface IInternalHttpClient {
  /** Resolves with the peer's unwrapped data or rejects with a peer service exception. */
  get<T>(
    service: PeerService,
    path: string,
    options?: InternalHttpGetOptions,
  ): Promise<T>;

  /** Performs a synchronous POST once. An uncertain outcome may have been applied by the peer. */
  post<T>(
    service: PeerService,
    path: string,
    body: Record<string, unknown>,
    timeoutMs?: number,
  ): Promise<InternalHttpPostResult<T>>;
}
